'use server';

import { revalidatePath } from 'next/cache';
import { safeError } from '@/lib/safe-error';
import { requireOwner, normalizeSymbol } from '@/lib/access';
import { Watchlist } from '@/database/models/watchlist.model';
import { removeAndPauseAlerts } from '@/lib/alert-store';
import { resolveCompany } from '@/lib/watchlist';

export async function setWatchlistMembership(input: string, added: boolean) {
  const userId = await requireOwner('membership');
  const symbol = normalizeSymbol(input);
  if (!symbol || typeof added !== 'boolean') {
    throw safeError('watchlist.set', 'INVALID_INPUT');
  }

  const key = { userId, symbol };
  try {
    if (added) {
      const company = await resolveCompany(symbol);
      if (!company) {
        // A retry of an existing save can succeed even during a provider outage.
        if (!await Watchlist.exists(key)) throw new Error();
      } else {
        try {
          await Watchlist.updateOne(key, { $set: { company } }, { upsert: true, runValidators: true });
        } catch (error) {
          // A concurrent upsert may already have inserted this exact user/symbol.
          if ((error as { code?: number })?.code !== 11000 || !await Watchlist.exists(key)) throw error;
        }
      }
    } else {
      await removeAndPauseAlerts(key);
    }
  } catch {
    throw safeError('watchlist.set', 'REQUEST_FAILED');
  }

  revalidatePath('/watchlist');
  revalidatePath('/stocks/' + symbol);
  return { added };
}
