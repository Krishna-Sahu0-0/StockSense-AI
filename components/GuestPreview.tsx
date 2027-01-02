'use client';

import { useEffect, useRef } from 'react';

export default function GuestPreview({ symbol, children }: { symbol: string; children: React.ReactNode }) {
    const preview = useRef<HTMLElement>(null);
    useEffect(() => {
        preview.current?.focus();
    }, [symbol]);

    return (
        <section ref={preview} id={'preview-' + symbol} tabIndex={-1} aria-label={symbol + ' preview'}
            className="scroll-mt-40 space-y-4 px-4 py-4 text-sm focus:outline-2 focus:-outline-offset-2 focus:outline-ring sm:px-6">
            {children}
        </section>
    );
}
