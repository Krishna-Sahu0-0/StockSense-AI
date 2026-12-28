import { geminiModel, validGeminiModel } from '../lib/gemini-model.ts';

function failure(status) {
    if (status === 401 || status === 403) return 'access_denied';
    if (status === 404) return 'model_unavailable';
    if (status === 429) return 'rate_limited';
    return status >= 500 ? 'server_error' : 'request_rejected';
}

export async function probeGemini(token, model, send) {
    if (!token?.trim()) return 'missing_key';
    if (!validGeminiModel(model)) return 'model_unavailable';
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
            headers, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: 'Synthetic headline: Example Co reports unchanged sales. Return only JSON {"id":"fixture","label":"neutral"}.' }] }],
                generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 256,
                    responseSchema: { type: 'OBJECT', required: ['id', 'label'], properties: {
                        id: { type: 'STRING' }, label: { type: 'STRING', enum: ['positive', 'negative', 'neutral'] },
                    } } },
            }),
        });
        if (!response.ok) return failure(response.status);
        const body = await response.json();
        const candidate = body?.candidates?.[0];
        if (body?.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY') return 'blocked';
        if (candidate?.finishReason === 'MAX_TOKENS') return 'truncated';
        if (candidate?.finishReason !== 'STOP') return 'invalid_response';
        const text = candidate.content?.parts?.[0]?.text;
        if (typeof text !== 'string' || text.length > 512) return 'invalid_response';
        const item = JSON.parse(text);
        return item?.id === 'fixture' && item.label === 'neutral' ? 'ok' : 'invalid_response';
    } catch (error) {
        if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'timeout';
        if (error?.name === 'SyntaxError') return 'invalid_response';
        return 'unavailable';
    }
}

if (import.meta.main) {
    const start = Date.now();
    const allowed = process.argv.length === 3 && process.argv[2] === '--staging' &&
        !process.env.CI && process.env.NODE_ENV !== 'test';
    const status = allowed ? await probeGemini(process.env.GEMINI_STAGING_API_KEY,
        geminiModel(process.env.GEMINI_SENTIMENT_MODEL), fetch) : 'disabled';
    console.log(JSON.stringify({ check: 'gemini_sentiment', status, elapsedMs: Date.now() - start }));
    process.exitCode = Number(status !== 'ok');
}
