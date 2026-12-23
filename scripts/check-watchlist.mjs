import { indexState, inspectStorage } from './check-storage.mjs';
import { MongoClient } from 'mongodb';

async function check() {
  const uri = process.env.WATCHLIST_CHECK_URI;
  if (!uri) throw new Error();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const storage = await inspectStorage(client.db(), 'watchlists');
    if (!storage) return;
    const { collection, indexes, capabilities } = storage;
    const membershipIndex = indexState(indexes, 'userId_1_symbol_1', 'userId,symbol', true);
    const uniqueIndex = membershipIndex === 'ready';
    const [result] = await collection.aggregate([
      { $group: {
        _id: { userId: '$userId', symbol: { $toUpper: { $trim: { input: '$symbol' } } } },
        count: { $sum: 1 },
      } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'groups' },
    ], { allowDiskUse: false, maxTimeMS: 30000 }).toArray();
    const duplicateGroups = result?.groups ?? 0;
    console.log({ ...capabilities, membershipIndex, uniqueIndex, duplicateGroups });
    if (!uniqueIndex || duplicateGroups) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

check().catch(() => {
  console.error('Watchlist check failed. Check WATCHLIST_CHECK_URI and read permissions.');
  process.exitCode = 1;
});
