'use client';

import React, { memo } from 'react';
import useTradingViewWidget from "@/hooks/useTradingViewWidget";
import {cn} from "@/lib/utils";

interface TradingViewWidgetProps {
    title?: string;
    scriptUrl: string;
    config: Record<string, unknown>;
    height?: number;
    className?: string;
}

const TradingViewWidget = ({ title, scriptUrl, config, height = 600, className }: TradingViewWidgetProps) => {
    const { containerRef, failed, retry } = useTradingViewWidget(scriptUrl, config, height);

    return (
        <div className="w-full">
            {title && <h3 className="font-semibold text-2xl text-gray-100 mb-5">{title}</h3>}
            <div className={cn(className, failed && 'hidden')} ref={containerRef} />
            {failed && <p role="status" className="rounded-lg border border-gray-600 p-4">
                TradingView widget unavailable. <button type="button" className="underline" onClick={retry}>Retry</button>
            </p>}
        </div>
    );
}

export default memo(TradingViewWidget);
