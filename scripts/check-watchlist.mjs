import { MongoClient } from 'mongodb';

async function check() {
  const uri = process.env.WATCHLIST_CHECK_URI;
  if (!uri) throw new Error();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const collection = client.db().collection('watchlists');
    const indexes = await collection.listIndexes().toArray();
    const uniqueIndex = indexes.some(({ key, unique, sparse, partialFilterExpression }) =>
      unique && !sparse && !partialFilterExpression &&
      Object.keys(key).join(',') === 'userId,symbol' && key.userId === 1 && key.symbol === 1);
    const [result] = await collection.aggregate([
      { $group: {
        _id: { userId: '$userId', symbol: { $toUpper: { $trim: { input: '$symbol' } } } },
        count: { $sum: 1 },
      } },
      { $match: { count: { $gt: 1 } } },
      { $count: 'groups' },
    ], { allowDiskUse: false, maxTimeMS: 30000 }).toArray();
    const duplicateGroups = result?.groups ?? 0;
    console.log({ uniqueIndex, duplicateGroups });
    if (!uniqueIndex || duplicateGroups) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

check().catch(() => {
  console.error('Watchlist check failed. Check WATCHLIST_CHECK_URI and read permissions.');
  process.exitCode = 1;
});
