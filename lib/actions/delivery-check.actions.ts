'use server';

import { getSession } from '@/lib/better-auth/auth';
import { checkDelivery } from '@/lib/nodemailer/delivery-check';

export async function requestDeliveryCheck() {
    try {
        const session = await getSession();
        return await checkDelivery(session?.user.email);
    } catch {
        return 'Check incomplete. Review Brevo transactional logs before trying again.';
    }
}
