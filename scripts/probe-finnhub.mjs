import { fetchFinnhub, isRecord } from '../lib/finnhub-transport.ts';

export async function probe(token, send) {
  if (!token?.trim()) return [{ check: 'staging', status: 'missing_config' }];
  const checks = [
    ['search', { q: 'NVDA' }],
    ['stock/profile2', { symbol: 'AAPL' }],
    ['quote', { symbol: 'AAPL' }],
  ];
  const rows = [];
  for (const [check, params] of checks) {
    const result = await fetchFinnhub(check, params, token, AbortSignal.timeout(3500), send, () => {});
    let status = result.status;
    if (status === 'ok') {
      const data = result.data;
      if (check === 'search' && !data.result.some(row => isRecord(row) && row.symbol === 'NVDA')) status = 'no_match';
      if (check === 'stock/profile2' && (typeof data.name !== 'string' || !data.name.trim())) status = 'malformed';
    }
    rows.push({ check, status });
    if (['http_401', 'http_429'].includes(status)) break;
  }
  return rows;
}

if (import.meta.main) {
  if (process.argv.length !== 3 || process.argv[2] !== '--staging' || process.env.CI || process.env.NODE_ENV === 'test') {
    console.error('Probe disabled. Use --staging only with an authorized FINNHUB_STAGING_API_KEY outside CI and tests.');
    process.exitCode = 1;
  } else {
    try {
      const rows = await probe(process.env.FINNHUB_STAGING_API_KEY, fetch);
      console.log(JSON.stringify(rows));
      process.exitCode = Number(rows.some(row => row.status !== 'ok'));
    } catch {
      console.error('Finnhub staging probe failed.');
      process.exitCode = 1;
    }
  }
}
