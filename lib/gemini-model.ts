// Pure helpers shared by server requests and the standalone staging probe.
export const defaultGeminiModel = 'gemini-3.5-flash-lite';

export function validGeminiModel(model: string) {
    return /^gemini-[a-z0-9.-]{1,80}$/.test(model);
}

export function geminiModel(value?: string) {
    return value?.trim() || defaultGeminiModel;
}
