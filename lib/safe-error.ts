import { randomUUID } from 'node:crypto';

// Only supply fixed operation names and codes. Never attach the original exception.
export function safeError(operation: string, code: string) {
    const details = { operation, code, correlationId: randomUUID() };
    console.error(details);
    return Object.assign(new Error(`Request failed (reference ${details.correlationId})`), details);
}

export type DatabaseStage = 'connection' | 'alert_init' | 'session_start' | 'transaction' |
    'membership_read' | 'membership_lock' | 'membership_write' | 'membership_delete' |
    'rule_read' | 'rule_write' | 'rule_pause' | 'commit' | 'refresh';

// Numeric server codes only. Driver messages, labels and nested causes can contain customer data.
const mongoCodes = new Set([6, 7, 13, 18, 20, 24, 26, 48, 50, 67, 68, 85, 86, 89, 91,
    112, 121, 189, 244, 246, 251, 263, 303, 8000, 10107, 11000, 11600, 11602, 13435]);

export function databaseFailure(operation: 'database.connect' | 'alert.write' | 'watchlist.set',
    stage: DatabaseStage, error: unknown, ready: boolean) {
    const candidate = (error as { code?: unknown } | null)?.code;
    const mongoCode = typeof candidate === 'number' && mongoCodes.has(candidate) ? candidate : null;
    const code = { 'database.connect': 'CONNECTION_FAILED', 'alert.write': 'WRITE_FAILED',
        'watchlist.set': 'DATABASE_ERROR' }[operation];
    const correlationId = randomUUID();
    // Keep the stage and reference together when Render splits multiline output.
    console.error(JSON.stringify({ operation, code, stage, ready, mongoCode, correlationId }));
    return Object.assign(new Error('Request failed (reference ' + correlationId + ')'), { operation, code, correlationId });
}
