import { randomUUID } from 'node:crypto';

// Only supply fixed operation names and codes. Never attach the original exception.
export function safeError(operation: string, code: string) {
    const details = { operation, code, correlationId: randomUUID() };
    console.error(details);
    return Object.assign(new Error(`Request failed (reference ${details.correlationId})`), details);
}
