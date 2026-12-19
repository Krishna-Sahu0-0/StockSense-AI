import { MongoClient } from 'mongodb';

// Deliberately bypass Mongoose initialization. This diagnostic never creates an index.
async function check() {
  const uri = process.env.ALERT_CHECK_URI;
  if (!uri) throw new Error();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const db = client.db();
    if (!await db.listCollections({ name: 'alerts' }, { nameOnly: true }).hasNext()) {
      console.log({ collectionExists: false, indexesReady: false });
      process.exitCode = 1;
      return;
    }
    const alerts = db.collection('alerts');
    const indexes = await alerts.listIndexes().toArray();
    const matches = (index, fields) => Object.keys(index.key).join(',') === fields &&
      Object.values(index.key).every(value => value === 1) && !index.sparse && !index.hidden &&
      (!index.collation || index.collation.locale === 'simple');
    const uniqueActive = indexes.some(index => index.name === 'unique_active_rule' &&
      matches(index, 'userId,symbol,kind,direction,threshold') && index.unique &&
      index.partialFilterExpression?.state === 'active' && Object.keys(index.partialFilterExpression).length === 1);
    const ownerLookup = indexes.some(index => index.name === 'owner_symbol_state' &&
      matches(index, 'userId,symbol,state') && !index.unique && !index.partialFilterExpression);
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
    console.log({ uniqueActive, ownerLookup, duplicateGroups });
    if (!uniqueActive || !ownerLookup || duplicateGroups) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

check().catch(() => {
  console.error('Alert check failed. Check ALERT_CHECK_URI, read permissions and existing record types.');
  process.exitCode = 1;
});
