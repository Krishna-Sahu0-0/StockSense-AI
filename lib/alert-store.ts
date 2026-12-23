import 'server-only';
import { Alert } from '@/database/models/alert.model';
import { Watchlist } from '@/database/models/watchlist.model';
import type { ClientSession, Connection } from 'mongoose';
import { databaseFailure, type DatabaseStage } from '@/lib/safe-error';

// One instance per action. Mongoose can retry the callback on the same session.
export class WriteTrace {
  stage: DatabaseStage = 'connection';

  private readonly readyAtStart: boolean;

  constructor(private readonly connection: Connection) {
    this.readyAtStart = connection.readyState === 1;
  }

  async transaction<T>(work: (session: ClientSession) => Promise<T>) {
    this.stage = 'alert_init';
    await Alert.init();
    this.stage = 'session_start';
    return this.connection.transaction(async session => {
      this.stage = 'transaction';
      const result = await work(session);
      this.stage = 'commit';
      return result;
    });
  }

  failure(operation: 'alert.write' | 'watchlist.set', error: unknown) {
    return databaseFailure(operation, this.stage, error, this.readyAtStart).correlationId;
  }
}

export async function removeAndPauseAlerts(key: { userId: string; symbol: string }, trace: WriteTrace) {
  await trace.transaction(async session => {
    trace.stage = 'membership_delete';
    await Watchlist.deleteOne(key, { session });
    trace.stage = 'rule_pause';
    await Alert.updateMany({ ...key, state: 'active' },
      { $set: { state: 'paused' }, $inc: { version: 1 } }, { session });
  });
}
