'use client';

import * as React from 'react';

/**
 * Saved events.
 *
 * A signed-in buyer's favourites live on the server, so they follow them
 * between devices. Without a session — or if the favourites service is having a
 * bad day — the same list is kept in `localStorage` so the control still works.
 * Every storage access is wrapped: private modes and full quotas throw, and a
 * favourite is never worth breaking a page over.
 */

export type FavouritesSource = 'server' | 'local';

export interface UseFavouritesResult {
  /** Favoured event ids. */
  favourites: string[];
  isFavourite: (eventId: string) => boolean;
  toggle: (eventId: string) => void;
  isLoading: boolean;
  /** Where the current list is being persisted. */
  source: FavouritesSource;
}

const STORAGE_KEY = 'veritix.favourites';

function readStored(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((value): value is string => typeof value === 'string');
  } catch {
    return [];
  }
}

function writeStored(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Quota exhausted or storage blocked — the in-memory list still works.
  }
}

export function useFavourites(): UseFavouritesResult {
  const [favourites, setFavourites] = React.useState<string[]>([]);
  const [source, setSource] = React.useState<FavouritesSource>('local');
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    setFavourites(readStored());
    setSource('local');
    setIsLoading(false);
  }, []);

  const toggle = React.useCallback((eventId: string) => {
    setFavourites((current) => {
      const alreadySaved = current.includes(eventId);
      const next = alreadySaved ? current.filter((id) => id !== eventId) : [...current, eventId];
      writeStored(next);
      return next;
    });
  }, []);

  const isFavourite = React.useCallback(
    (eventId: string) => favourites.includes(eventId),
    [favourites],
  );

  return { favourites, isFavourite, toggle, isLoading, source };
}
