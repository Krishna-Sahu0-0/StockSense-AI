import 'server-only';
import { Alert } from '@/database/models/alert.model';
import { Watchlist } from '@/database/models/watchlist.model';

export async function removeAndPauseAlerts(key: { userId: string; symbol: string }) {
  await Alert.init();
  await Watchlist.db.transaction(async session => {
    await Watchlist.deleteOne(key, { session });
    await Alert.updateMany({ ...key, state: 'active' },
      { $set: { state: 'paused' }, $inc: { version: 1 } }, { session });
  });
}
