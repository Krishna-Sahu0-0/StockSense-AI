'use client';
import { useEffect, useRef, useState } from 'react';

export default function useTradingViewWidget(scriptUrl: string, config: Record<string, unknown>, height: number) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const settings = JSON.stringify(config);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        setFailed(false);
        const host = document.createElement('div');
        host.className = 'tradingview-widget-container' + (container.classList.contains('custom-chart') ? ' custom-chart' : '');
        const widget = document.createElement('div');
        widget.className = 'tradingview-widget-container__widget';
        widget.style.height = height + 'px';
        const script = document.createElement('script');
        script.src = scriptUrl;
        script.async = true;
        script.textContent = settings;
        const fail = () => {
            if (container.contains(host)) {
                host.remove();
                setFailed(true);
            }
        };
        script.onerror = fail;
        host.append(widget, script);
        container.replaceChildren(host);
        const timer = window.setTimeout(() => {
            if (!host.querySelector('iframe')) fail();
        }, 15000);
        return () => {
            window.clearTimeout(timer);
            script.onerror = null;
            host.remove();
        };
    }, [scriptUrl, settings, height, attempt]);

    return { containerRef, failed, retry: () => setAttempt(value => value + 1) };
}
