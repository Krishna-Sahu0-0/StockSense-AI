import type { MailResult } from '@/lib/nodemailer';

// Count actual submissions (including local capture), never configuration checks.
export function outcome(status: string, receipt?: MailResult) {
    const attempted = !!receipt && receipt.attempted !== false;
    const eligible = !['skipped', 'suppressed', 'not-due'].includes(status);
    return {
        status,
        eligible: Number(eligible),
        skipped: Number(!attempted),
        rejected: Number(attempted && receipt?.status === 'permanent'),
        ...(receipt && 'code' in receipt && { code: receipt.code }),
        attempted: Number(attempted),
        accepted: Number(status === 'accepted'),
        captured: Number(status === 'captured'),
        failed: Number(['failed', 'permanent', 'exhausted'].includes(status)),
        unknown: Number(status === 'unknown'),
        retryable: Number(status === 'retryable'),
    };
}
