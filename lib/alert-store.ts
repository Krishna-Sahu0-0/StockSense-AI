import 'server-only';
import { Alert } from '@/database/models/alert.model';
import { Watchlist } from '@/database/models/watchlist.model';
import type { ClientSession, Connection } from 'mongoose';
import { databaseFailure, type DatabaseStage } from '@/lib/safe-error';

// createIndexes is additive. A failed attempt must not poison subsequent writes.
const readiness = new WeakMap<object, Promise<void>>();

async function prepareAlerts(connection: Connection) {
  if (connection !== Alert.db || connection !== Watchlist.db || connection.readyState !== 1 || !connection.db) {
    throw new Error('Alert storage unavailable');
  }
  const db = connection.db;
  let pending = readiness.get(db);
  if (!pending) {
    pending = Alert.createIndexes().then(() => undefined).catch(error => {
      readiness.delete(db);
      throw error;
    });
    readiness.set(db, pending);
  }
  await pending;
}

// One instance per action. Mongoose can retry the callback on the same session.
export class WriteTrace {
  stage: DatabaseStage = 'connection';

  private readonly readyAtStart: boolean;

  constructor(private readonly connection: Connection) {
    this.readyAtStart = connection.readyState === 1;
  }

  async transaction<T>(work: (session: ClientSession) => Promise<T>) {
    if (!this.readyAtStart) throw new Error('Connection unavailable');
    this.stage = 'alert_init';
    await prepareAlerts(this.connection);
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
    const removal = await Watchlist.deleteOne(key, { session });
    if (removal.deletedCount === 0) return;
    trace.stage = 'rule_pause';
    await Alert.updateMany({ ...key, state: 'active' },
      { $set: { state: 'paused' }, $inc: { version: 1 } }, { session });
  });
}
