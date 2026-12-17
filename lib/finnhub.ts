import 'server-only';

// Keep the authenticated transport private to the server and pinned to Finnhub.
export async function fetchJSON<T>(path: string, revalidate: number): Promise<T> {
    const token = process.env.FINNHUB_API_KEY;
    if (!token) throw new Error('Missing Finnhub configuration');

    const response = await fetch(`https://finnhub.io/api/v1${path}`, {
        headers: { 'X-Finnhub-Token': token },
        redirect: 'error',
        cache: 'force-cache',
        next: { revalidate },
    });
    if (!response.ok) throw new Error('Finnhub request failed');
    return response.json();
}
