'use client';

import { useRef, useState, type ReactNode } from 'react';
import { saveAdministration } from '@/lib/actions/admin.actions';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export default function AdminForm({ children, operation, version, label, title }: {
    children: ReactNode;
    operation: 'draft' | 'catalog' | 'publish' | 'unpublish';
    version: number;
    label: string;
    title?: string;
}) {
    const form = useRef<HTMLFormElement>(null);
    const busy = useRef(false);
    const [pending, setPending] = useState(false);
    const [message, setMessage] = useState('');
    const [confirm, setConfirm] = useState(false);

    async function save() {
        if (!form.current || busy.current) return;
        busy.current = true;
        const data = new FormData(form.current);
        setPending(true);
        setMessage('');
        try {
            const result = await saveAdministration('', data);
            setMessage(result);
            // Keep the editor intact on rejection, including a version conflict.
            if (result === 'Saved.' && operation === 'draft') form.current?.reset();
        } catch {
            setMessage('Could not confirm this change. Check the connection and reload before retrying.');
        } finally {
            setPending(false);
            busy.current = false;
        }
    }

    return (
        <form ref={form} method="post" className="min-w-0 space-y-4" onChange={() => setMessage('')}
            onSubmit={event => {
                event.preventDefault();
                if (operation === 'unpublish') setConfirm(true);
                else void save();
            }}>
            <input type="hidden" name="operation" value={operation} />
            <input type="hidden" name="version" value={version} />
            <fieldset disabled={pending} className="min-w-0 space-y-4 empty:hidden">{children}</fieldset>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {operation === 'unpublish' ? (
                    <Dialog open={confirm} onOpenChange={setConfirm}>
                        <DialogTrigger asChild>
                            <Button type="button" variant="outline" className="h-11 text-loss" disabled={pending}>
                                {pending ? 'Saving…' : label}
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="max-h-[90dvh] overflow-auto" showCloseButton={false}>
                            <DialogTitle>Unpublish this update?</DialogTitle>
                            <DialogDescription className="wrap-anywhere">
                                “{title}” will leave the dashboard and return to drafts.
                            </DialogDescription>
                            <DialogFooter>
                                <DialogClose asChild><Button type="button" variant="outline" className="h-11">Cancel</Button></DialogClose>
                                <DialogClose asChild>
                                    <Button type="button" variant="destructive" className="h-11" onClick={save}>Confirm unpublish</Button>
                                </DialogClose>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                ) : (
                    <Button type="submit" className="min-h-11" disabled={pending} aria-busy={pending}>
                        {pending ? 'Saving…' : label}
                    </Button>
                )}
                {message && <p role={message === 'Saved.' ? 'status' : 'alert'}
                    className={message === 'Saved.' ? 'text-primary' : 'text-loss'}>{message}</p>}
            </div>
        </form>
    );
}
