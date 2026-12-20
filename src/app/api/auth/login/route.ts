import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import { forwardToBackend, toResponse } from '@/lib/api/server';
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  sessionSigningConfigured,
  signSession,
} from '@/lib/session';
import type { User } from '@/types';

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

const backendUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  name: z.string().min(1).optional(),
  displayName: z.string().min(1).optional(),
  avatarUrl: z.string().optional(),
  walletAddress: z.string().optional(),
});

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function secureCookie(): boolean {
  return process.env.NODE_ENV === 'production';
}

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown';
  const realIp = request.headers.get('x-real-ip');
  return realIp?.trim() || 'unknown';
}

function isRateLimited(key: string): { limited: boolean; retryAfter: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { limited: false, retryAfter: 0 };
  }

  entry.count += 1;
  loginAttempts.set(key, entry);
  if (entry.count > LOGIN_MAX_ATTEMPTS) {
    return { limited: true, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { limited: false, retryAfter: 0 };
}

export async function POST(request: NextRequest) {
  const parsed = credentialsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Enter a valid email and password.' },
      { status: 400 },
    );
  }

  const ip = clientIp(request);
  const email = parsed.data.email.toLowerCase();
  const ipLimit = isRateLimited(`ip:${ip}`);
  const emailLimit = isRateLimited(`email:${email}`);
  if (ipLimit.limited || emailLimit.limited) {
    const retryAfter = Math.max(ipLimit.retryAfter, emailLimit.retryAfter);
    return NextResponse.json(
      { message: 'Too many sign-in attempts. Please try again later.' },
      {
        status: 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(retryAfter),
        },
      },
    );
  }

  if (!sessionSigningConfigured()) {
    return NextResponse.json(
      { message: 'Sign-in is not configured.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const response = await forwardToBackend<unknown>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(parsed.data),
    });
    const responseObject =
      response && typeof response === 'object' && !Array.isArray(response)
        ? (response as Record<string, unknown>)
        : null;
    const userValue = responseObject?.user ?? response;
    const parsedUser = backendUserSchema.safeParse(userValue);

    if (!parsedUser.success) {
      return NextResponse.json(
        { message: 'The sign-in service returned an invalid user.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const user: User = {
      id: parsedUser.data.id,
      email: parsedUser.data.email,
      name: parsedUser.data.name ?? parsedUser.data.displayName ?? parsedUser.data.email,
      ...(parsedUser.data.avatarUrl ? { avatarUrl: parsedUser.data.avatarUrl } : {}),
      ...(parsedUser.data.walletAddress
        ? { walletAddress: parsedUser.data.walletAddress }
        : {}),
    };
    const token = await signSession(user);
    const result = NextResponse.json(user, { headers: { 'Cache-Control': 'no-store' } });

    result.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: secureCookie(),
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    return result;
  } catch (error) {
    return toResponse(error);
  }
}
