function failure(status) {
    if (status === 403) return 'access_denied';
    if (status === 404) return 'model_unavailable';
    if (status === 429) return 'rate_limited';
    return 'unavailable';
}

export async function probeGemini(token, model, send) {
    if (!token?.trim() || !/^gemini-[a-z0-9.-]{1,80}$/.test(model)) return 'missing_or_invalid_config';
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + model;
    const headers = { 'x-goog-api-key': token.trim(), 'Content-Type': 'application/json' };
    try {
        const metadata = await send(endpoint, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) });
        if (!metadata.ok) return failure(metadata.status);
        const info = await metadata.json();
        if (info.name !== 'models/' + model || !info.supportedGenerationMethods?.includes('generateContent')) {
            return 'unsupported';
        }
        const response = await send(endpoint + ':generateContent', {
            headers, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: 'Synthetic headline: Example Co reports unchanged sales. Return only JSON {"id":"fixture","label":"neutral"}.' }] }],
                generationConfig: { responseMimeType: 'application/json', temperature: 0, maxOutputTokens: 256 },
            }),
        });
        if (!response.ok) return failure(response.status);
        const text = (await response.json())?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (typeof text !== 'string' || text.length > 512) return 'invalid_response';
        const item = JSON.parse(text);
        return item?.id === 'fixture' && item.label === 'neutral' ? 'ok' : 'invalid_response';
    } catch {
        return 'unavailable';
    }
}

if (import.meta.main) {
    const allowed = process.argv.length === 3 && process.argv[2] === '--staging' &&
        !process.env.CI && process.env.NODE_ENV !== 'test';
    const status = allowed ? await probeGemini(process.env.GEMINI_STAGING_API_KEY,
        process.env.GEMINI_SENTIMENT_MODEL || 'gemini-2.5-flash-lite', fetch) : 'disabled';
    console.log(JSON.stringify({ check: 'gemini_sentiment', status }));
    process.exitCode = Number(status !== 'ok');
}
