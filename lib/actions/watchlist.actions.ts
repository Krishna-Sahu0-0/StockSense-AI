'use server';

import { safeError } from '@/lib/safe-error';
import { requireOwner, validSymbol } from '@/lib/access';
import { Watchlist } from '@/database/models/watchlist.model';

export async function toggleWatchlist(symbol: string, company: string): Promise<{ added: boolean }> {
  const userId = await requireOwner('toggle');
  if (!validSymbol(symbol) || typeof company !== 'string' || !company.trim() ||
      company.length > 120 || /[<>\r\n]/.test(company)) {
    throw safeError('watchlist.toggle', 'INVALID_INPUT');
  }

  try {
    const normalizedSymbol = symbol.toUpperCase();

    const existing = await Watchlist.findOne({ userId, symbol: normalizedSymbol });

    if (existing) {
      await Watchlist.deleteMany({ userId, symbol: normalizedSymbol });
      return { added: false };
    }

    await Watchlist.create({
      userId,
      symbol: normalizedSymbol,
      company: company.trim(),
    });

    return { added: true };
  } catch {
    throw safeError('watchlist.toggle', 'REQUEST_FAILED');
  }
}
