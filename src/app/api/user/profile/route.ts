import { z } from 'zod';
import { NextResponse, type NextRequest } from 'next/server';
import {
  callBackend,
  forwardToBackend,
  readSessionUserId,
  toResponse,
  unauthorized,
} from '@/lib/api/server';

const httpUrl = z
  .string()
  .url()
  .refine((value) => {
    try {
      return ['http:', 'https:'].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  }, 'Avatar URL must use http or https');

const DISPLAY_NAME_MIN = 2;
const DISPLAY_NAME_MAX = 60;

const profileBody = z.object({
  displayName: z.string().trim().min(DISPLAY_NAME_MIN).max(DISPLAY_NAME_MAX),
  avatarUrl: httpUrl.max(500).nullable().optional(),
  city: z.string().trim().min(2).max(80).nullable().optional(),
});

interface ProfileResponse {
  displayName: string;
  avatarUrl?: string | null;
  city?: string | null;
  email?: string;
}

interface ProfileRecord {
  displayName?: unknown;
  avatarUrl?: unknown;
  city?: unknown;
  email?: unknown;
}

export async function PATCH(request: NextRequest) {
  const userId = await readSessionUserId(request);
  if (!userId) return unauthorized();

  const contentType = request.headers.get('content-type') ?? '';
  let raw: unknown = null;

  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ message: 'Check the profile details and try again.' }, { status: 422 });
    }
    const displayName = form.get('displayName');
    const avatarUrl = form.get('avatarUrl');
    const city = form.get('city');
    const avatar = form.get('avatar');
    raw = {
      ...(typeof displayName === 'string' ? { displayName } : {}),
      ...(typeof avatarUrl === 'string' ? { avatarUrl } : {}),
      ...(typeof city === 'string' ? { city } : {}),
    };
    if (!raw.avatarUrl && avatar instanceof File && avatar.size > 0) {
      const bytes = Buffer.from(await avatar.arrayBuffer());
      const mime = avatar.type || 'application/octet-stream';
      raw.avatarUrl = `data:${mime};base64,${bytes.toString('base64')}`;
    }
  } else {
    raw = await request.json().catch(() => null);
  }

  const parsed = profileBody.safeParse(raw);

  if (!parsed.success) {
    return NextResponse.json(
      {
        message: 'Check the profile details and try again.',
        fields: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      },
      { status: 422 },
    );
  }

  const patch: Record<string, unknown> & { userId: string } = {
    userId,
    displayName: parsed.data.displayName,
  };
  if (parsed.data.avatarUrl !== undefined) patch.avatarUrl = parsed.data.avatarUrl;
  if (parsed.data.city !== undefined) patch.city = parsed.data.city;

  try {
    const updated = await callBackend<ProfileRecord>('/user/profile', patch);
    const response: ProfileResponse = {
      displayName: str(updated.displayName) ?? parsed.data.displayName,
    };
    if (updated.avatarUrl !== undefined) response.avatarUrl = str(updated.avatarUrl) ?? null;
    if (updated.city !== undefined) response.city = str(updated.city) ?? null;
    if (updated.email !== undefined) response.email = str(updated.email);

    return NextResponse.json(response, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toResponse(error);
  }
}

/** DELETE /api/user/profile: delete the signed-in user's account. */
export async function DELETE(request: NextRequest) {
  const userId = await readSessionUserId(request);
  if (!userId) return unauthorized();

  try {
    await forwardToBackend('/user/profile', {
      method: 'DELETE',
      body: JSON.stringify({ userId }),
    });
    return NextResponse.json({ deleted: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return toResponse(error);
  }
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}
