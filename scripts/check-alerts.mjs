import { indexState, inspectStorage } from './check-storage.mjs';
import { MongoClient } from 'mongodb';

// Deliberately bypass Mongoose initialization. This diagnostic never creates an index.
async function check() {
  const uri = process.env.ALERT_CHECK_URI;
  if (!uri) throw new Error();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const storage = await inspectStorage(client.db(), 'alerts');
    if (!storage) return;
    const { collection: alerts, indexes, capabilities } = storage;
    const activeIndex = indexState(indexes, 'unique_active_rule', 'userId,symbol,kind,direction,threshold', true, true);
    const lookupIndex = indexState(indexes, 'owner_symbol_state', 'userId,symbol,state', false);
    const uniqueActive = activeIndex === 'ready';
    const ownerLookup = lookupIndex === 'ready';
    const [result] = await alerts.aggregate([
      { $match: { state: 'active' } },
      { $group: { _id: {
        userId: '$userId', symbol: { $toUpper: { $trim: { input: '$symbol' } } },
        kind: '$kind', direction: '$direction', threshold: '$threshold',
      }, count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'groups' },
    ], { allowDiskUse: false, maxTimeMS: 30000 }).toArray();
    const duplicateGroups = result?.groups ?? 0;
    console.log({ ...capabilities, activeIndex, lookupIndex, uniqueActive, ownerLookup, duplicateGroups });
    if (!uniqueActive || !ownerLookup || duplicateGroups) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

check().catch(() => {
  console.error('Alert check failed. Check ALERT_CHECK_URI, read permissions and existing record types.');
  process.exitCode = 1;
});
