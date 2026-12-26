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
        if (!scriptUrl) return;
        let active = true;
        const host = document.createElement('div');
        host.style.height = height + 'px';
        host.style.width = '100%';
        host.className = 'tradingview-widget-container' + (container.classList.contains('custom-chart') ? ' custom-chart' : '');
        const widget = document.createElement('div');
        widget.className = 'tradingview-widget-container__widget';
        widget.style.height = height + 'px';
        const script = document.createElement('script');
        script.src = scriptUrl;
        script.async = true;
        script.textContent = settings;
        const dispose = () => {
            active = false;
            window.clearTimeout(timer);
            script.onerror = null;
            script.onload = null;
            script.remove();
            host.remove();
        };
        const fail = () => {
            if (!active || !container.contains(host)) return;
            dispose();
            setFailed(true);
        };
        const checkFrame = () => {
            if (active && !host.querySelector('iframe')) fail();
        };
        let timer = window.setTimeout(checkFrame, 15000);
        script.onload = () => {
            if (!active) return;
            // Give a slow script its own frame-creation window after download.
            window.clearTimeout(timer);
            timer = window.setTimeout(checkFrame, 15000);
        };
        script.onerror = fail;
        host.append(widget, script);
        container.replaceChildren(host);
        return dispose;
    }, [scriptUrl, settings, height, attempt]);

    return { containerRef, failed, retry: () => setAttempt(value => value + 1) };
}
