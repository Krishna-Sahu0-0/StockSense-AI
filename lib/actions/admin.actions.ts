'use server';

import { revalidatePath } from 'next/cache';
import { changeAdministration } from '@/lib/admin';
import { safeError } from '@/lib/safe-error';

export async function saveAdministration(_: string, data: FormData) {
    try {
        if (!await changeAdministration(data)) return 'Check your input or reload for the latest version.';
    } catch {
        safeError('administration.write', 'REQUEST_FAILED');
        return 'Unable to save this change.';
    }
    revalidatePath('/');
    revalidatePath('/admin');
    return 'Saved.';
}
