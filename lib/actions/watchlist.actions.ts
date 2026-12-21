'use server';

import { revalidatePath } from 'next/cache';
import { safeError } from '@/lib/safe-error';
import { limitRequests, normalizeSymbol } from '@/lib/access';
import { getSession } from '@/lib/better-auth/auth';
import { Watchlist } from '@/database/models/watchlist.model';
import { removeAndPauseAlerts } from '@/lib/alert-store';
import { verifyListing } from '@/lib/watchlist';

export async function setWatchlistMembership(input: string, added: boolean) {
  const session = await getSession().catch(() => undefined);
  if (session === undefined) return { ok: false, code: 'SESSION_UNAVAILABLE' } as const;
  if (!session) return { ok: false, code: 'SESSION_REQUIRED' } as const;
  const userId = session.user.id;
  try {
    limitRequests('membership', userId);
  } catch {
    return { ok: false, code: 'RATE_LIMITED' } as const;
  }
  const symbol = normalizeSymbol(input);
  if (!symbol || typeof added !== 'boolean') {
    return { ok: false, code: 'INVALID_INPUT' } as const;
  }

  const key = { userId, symbol };
  try {
    if (added) {
      if (!await Watchlist.exists(key)) {
        const listing = await verifyListing(symbol).catch(() =>
          ({ ok: false, code: 'PROVIDER_UNAVAILABLE' } as const));
        if (!listing.ok) return listing;
        try {
          await Watchlist.updateOne(key, { $setOnInsert: { company: listing.company } }, { upsert: true, runValidators: true });
        } catch (error) {
          // A concurrent upsert may already have inserted this exact user/symbol.
          if ((error as { code?: number })?.code !== 11000 || !await Watchlist.exists(key)) throw error;
        }
      }
    } else {
      await removeAndPauseAlerts(key);
    }
  } catch {
    safeError('watchlist.set', 'DATABASE_ERROR');
    return { ok: false, code: 'DATABASE_ERROR' } as const;
  }

  revalidatePath('/watchlist');
  revalidatePath('/stocks/' + symbol);
  return { ok: true, added } as const;
}
