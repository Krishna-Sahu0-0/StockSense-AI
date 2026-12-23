import assert from 'node:assert/strict';

export async function testWriteDiagnostics({ load, modules, logs, outputs, rule }) {
    const saved = { ...modules };
    let target;
    let code;
    function inject(stage) {
        if (target !== stage) return;
        throw Object.assign(new Error('mongodb://SENTINEL_USER:SENTINEL_PASSWORD@host/SENTINEL_DB'), {
            code, keyValue: { userId: 'SENTINEL_ACCOUNT' }, query: 'SENTINEL_QUERY',
        });
    }
    const db = {
        db: {},
        readyState: 1,
        async transaction(work) {
            inject('session_start');
            const result = await work({});
            inject('commit');
            return result;
        },
    };
    class Alert {
        static db = db;
        static async createIndexes() { inject('alert_init'); }
        static countDocuments() { return { session: () => 0 }; }
        static async updateMany() { inject('rule_pause'); }
        async save() { inject('rule_write'); }
    }
    try {
        modules['@/database/models/alert.model'] = { Alert };
        modules['@/database/models/watchlist.model'] = { Watchlist: {
            db,
            async updateOne() { inject('membership_lock'); return { matchedCount: 1 }; },
            async deleteOne() { inject('membership_delete'); return { deletedCount: 1 }; },
        } };
        modules['@/lib/alert-store'] = await load('lib/alert-store.ts');
        const alerts = await load('lib/actions/alert.actions.ts');
        const watch = await load('lib/actions/watchlist.actions.ts');
        const references = new Set();
        const common = [['alert_init', 'SENTINEL_CODE'], ['alert_init', 85], ['alert_init', 11000],
            ['session_start', 20]];
        for (const removal of [false, true]) {
            const cases = removal ? [['membership_delete', 13], ['rule_pause', 112], ['commit', 251]]
                : [['membership_lock', 20], ['rule_write', 121], ['rule_write', 999999]];
            for ([target, code] of [...common, ...cases]) {
                db.db = {};
                const before = logs.length;
                const result = removal ? await watch.setWatchlistMembership('JPM', false)
                    : await alerts.createAlert('JPM', rule);
                outputs.push(result);
                assert.equal(logs.length, before + 1);
                const [entry] = logs.at(-1);
                assert.deepEqual({ ...result }, { ok: false, code: removal ? 'DATABASE_ERROR' : 'WRITE_FAILED',
                    reference: entry.correlationId });
                assert.deepEqual({ ...entry }, { operation: removal ? 'watchlist.set' : 'alert.write',
                    code: result.code, stage: target, ready: true, correlationId: result.reference,
                    mongoCode: typeof code === 'number' && code !== 999999 ? code : null });
                assert.ok(!references.has(result.reference));
                references.add(result.reference);
            }
        }
        console.log('Write diagnostics passed for 14 injected failures across alert creation and watchlist removal');
    } finally {
        Object.assign(modules, saved);
    }
}
