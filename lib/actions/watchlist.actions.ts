'use server';

import { revalidatePath } from 'next/cache';
import { limitRequests, normalizeSymbol } from '@/lib/access';
import { getSession } from '@/lib/better-auth/auth';
import { Watchlist } from '@/database/models/watchlist.model';
import { removeAndPauseAlerts, WriteTrace } from '@/lib/alert-store';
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
  const trace = new WriteTrace(Watchlist.db);
  try {
    if (added) {
      trace.stage = 'membership_read';
      if (!await Watchlist.exists(key)) {
        const listing = await verifyListing(symbol).catch(() =>
          ({ ok: false, code: 'PROVIDER_UNAVAILABLE' } as const));
        if (!listing.ok) return listing;
        try {
          trace.stage = 'membership_write';
          await Watchlist.updateOne(key, { $setOnInsert: { company: listing.company } }, { upsert: true, runValidators: true });
        } catch (error) {
          // A concurrent upsert may already have inserted this exact user/symbol.
          if ((error as { code?: number })?.code !== 11000 || !await Watchlist.exists(key)) throw error;
        }
      }
    } else {
      await removeAndPauseAlerts(key, trace);
    }
    trace.stage = 'refresh';
    revalidatePath('/watchlist');
    revalidatePath('/stocks/' + symbol);
  } catch (error) {
    return { ok: false, code: 'DATABASE_ERROR', reference: trace.failure('watchlist.set', error) } as const;
  }

  return { ok: true, added } as const;
}
