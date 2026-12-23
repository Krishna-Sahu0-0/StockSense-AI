// Counts describe this worker invocation. A transport call includes local capture
// and preflight rejection. A provider acceptance is never an inbox receipt.
export function outcome(status: string, attempted = false) {
    const skipped = ['skipped', 'suppressed', 'not-due'].includes(status);
    return {
        status,
        eligible: Number(!skipped),
        skipped: Number(skipped),
        attempted: Number(attempted),
        accepted: Number(status === 'accepted'),
        captured: Number(status === 'captured'),
        failed: Number(['failed', 'permanent', 'exhausted'].includes(status)),
        unknown: Number(status === 'unknown'),
        retryable: Number(status === 'retryable'),
    };
}
