'use server';

import { loadNotificationSettings } from '@/lib/notification-settings';

export async function readNotificationSettings() {
    try {
        const settings = await loadNotificationSettings();
        if (!settings) return { status: 'signed-out' } as const;
        return { status: 'ready', settings } as const;
    } catch {
        return { status: 'unavailable' } as const;
    }
}
