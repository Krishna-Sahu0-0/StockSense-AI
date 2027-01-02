'use client';

import Link from 'next/link';
import { StockSenseMark } from '@/components/StockSenseBrand';

export default function RecoveryScreen({ missing = false }: { missing?: boolean }) {
    return (
        <main className="workspace grid min-h-dvh place-items-center py-10">
            <section className="panel w-full max-w-md space-y-4 p-5 sm:p-8">
                <div className="flex items-center gap-2 font-semibold">
                    <StockSenseMark size={36} /> StockSense AI
                </div>
                <p className="text-sm font-medium text-primary">{missing ? '404' : 'Page unavailable'}</p>
                <h1 className="text-2xl font-semibold">
                    {missing ? 'This page could not be found' : 'We couldn’t load this page'}
                </h1>
                <p className="text-muted-foreground">
                    {missing ? 'Check the address or search for a ticker from Markets.'
                        : 'Check your connection and try again. If the problem continues, return to Markets.'}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                    {!missing && <button type="button" className="action min-h-11 px-4" onClick={() => window.location.reload()}>
                        Try again
                    </button>}
                    <Link prefetch={false} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline" href="/">
                        Back to markets
                    </Link>
                </div>
            </section>
        </main>
    );
}
