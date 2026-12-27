import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';

export async function testAdmin({ load, modules, mongoose }) {
    const db = mongoose.connection.db;
    modules['node:crypto'] = { createHash, randomUUID };
    modules['next/navigation'].notFound = () => { throw new Error('Denied'); };
    modules['@/database/mongoose'] = { connectToDatabase: async () => mongoose };
    modules['@/lib/constants'] = load('lib/constants');
    const auth = modules['@/lib/better-auth/auth'];
    const original = auth.getSession;
    const previous = process.env.STOCKSENSE_ADMIN_IDS;
    const { administration, dashboardContent } = load('lib/admin');
    const { saveAdministration } = load('lib/actions/admin.actions');
    const submit = (operation, values = {}) => {
        const data = new FormData();
        for (const [name, value] of Object.entries({ version: '0', operation, ...values })) data.set(name, value);
        return saveAdministration('', data);
    };
    try {
        delete process.env.STOCKSENSE_ADMIN_IDS;
        auth.getSession = async () => ({ user: { id: 'admin', role: 'admin' } });
        await assert.rejects(administration(), /Denied/);
        process.env.STOCKSENSE_ADMIN_IDS = 'admin';
        for (const session of [null, { user: { id: 'other', role: 'admin' } }]) {
            auth.getSession = async () => session;
            await assert.rejects(administration(), /Denied/);
            assert.notEqual(await submit('catalog', { symbols: 'X', role: 'admin', userId: 'admin' }), 'Saved.');
        }
        auth.getSession = async () => ({ user: { id: 'admin' } });
        assert.notEqual(await submit('promote', { userId: 'other' }), 'Saved.');
        assert.notEqual(await submit('catalog', { symbols: 'JPM, JPM' }), 'Saved.');
        assert.equal(await submit('catalog', { symbols: 'jpm, META' }), 'Saved.');
        assert.notEqual(await submit('catalog', { symbols: 'OLD' }), 'Saved.');
        assert.deepEqual((await dashboardContent()).symbols, ['JPM', 'META']);
        assert.notEqual(await submit('draft', { title: '<script>', body: 'bad' }), 'Saved.');
        assert.equal(await submit('draft', { title: 'Test news', body: 'Plain text' }), 'Saved.');
        assert.equal((await dashboardContent()).stories.length, 0);
        const [story] = (await administration()).stories;
        const ref = { id: story._id, version: '1' };
        assert.equal(await submit('publish', ref), 'Saved.');
        assert.equal((await dashboardContent()).stories[0].title, 'Test news');
        assert.notEqual(await submit('publish', ref), 'Saved.');
        assert.equal(await submit('unpublish', { ...ref, version: '2' }), 'Saved.');
        assert.equal((await dashboardContent()).stories.length, 0);
        const audit = await db.collection('adminAudit').find().toArray();
        assert.equal(audit.length, 4);
        assert.ok(audit.every(row => /^[a-f0-9]{64}$/.test(row.actor)));
        await db.collection('digestDeliveries').insertMany([
            { result: { status: 'accepted' }, email: 'secret@example.invalid' },
            { result: { status: 'secret@example.invalid' } },
        ]);
        const metrics = await administration();
        assert.doesNotMatch(JSON.stringify(metrics), /secret|example.invalid|fixture-id/);
        assert.ok(metrics.jobs.some(job => job.name === 'Daily digest' && job.counts[0]?.count === 1));
        for (const ids of ['Admin', 'administrator', 'admin,invalid@email', '']) {
            process.env.STOCKSENSE_ADMIN_IDS = ids;
            await assert.rejects(administration(), /Denied/);
            assert.notEqual(await submit('catalog', { version: '1', symbols: 'NVDA' }), 'Saved.');
        }
        assert.equal(await db.collection('adminAudit').countDocuments(), 4);
        console.log('Admin denial, revocation, role spoofing, catalog, publication, audit and aggregate privacy passed');
    } finally {
        auth.getSession = original;
        if (previous === undefined) delete process.env.STOCKSENSE_ADMIN_IDS;
        else process.env.STOCKSENSE_ADMIN_IDS = previous;
    }
}
