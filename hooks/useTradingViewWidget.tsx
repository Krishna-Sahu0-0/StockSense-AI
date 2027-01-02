'use client';

import { useEffect, useRef, useState } from 'react';

type Phase = 'waiting' | 'loading' | 'mounted' | 'failed';
const timeout = 15000;

export default function useTradingViewWidget(
    scriptUrl: string, config: Record<string, unknown>, title: string, eager = false,
) {
    const containerRef = useRef<HTMLDivElement>(null);
    const [phase, setPhase] = useState<Phase>('waiting');
    const [attempt, setAttempt] = useState(0);
    const settings = JSON.stringify(config);

    useEffect(() => {
        const container = containerRef.current;
        if (!container || !scriptUrl) return;

        let active = true;
        let near: IntersectionObserver | undefined;
        let frames: MutationObserver | undefined;
        let timer: number | undefined;
        let host: HTMLDivElement | undefined;
        let script: HTMLScriptElement | undefined;

        function dispose() {
            active = false;
            near?.disconnect();
            frames?.disconnect();
            window.clearTimeout(timer);
            if (script) {
                script.onerror = null;
                script.onload = null;
                script.remove();
            }
            host?.remove();
        }

        function mount() {
            if (!active || host || !container) return;
            near?.disconnect();
            setPhase('loading');
            host = document.createElement('div');
            host.className = 'tradingview-widget-container';
            const widget = document.createElement('div');
            widget.className = 'tradingview-widget-container__widget';
            script = document.createElement('script');
            script.src = scriptUrl;
            script.async = true;
            script.textContent = settings;

            const fail = () => {
                if (!active) return;
                dispose();
                setPhase('failed');
            };
            const deadline = () => {
                window.clearTimeout(timer);
                timer = window.setTimeout(fail, timeout);
            };

            // Observe only the local frame element. Its contents can still be an error page.
            let mounted = false;
            const inspect = () => {
                if (!active) return;
                const frame = host?.querySelector('iframe');
                if (frame) {
                    if (!frame.title) frame.title = title + ' · TradingView';
                    window.clearTimeout(timer);
                    if (!mounted) setPhase('mounted');
                    mounted = true;
                } else if (mounted) {
                    mounted = false;
                    setPhase('loading');
                    deadline();
                }
            };
            frames = new MutationObserver(inspect);
            frames.observe(host, { childList: true, subtree: true });
            script.onerror = fail;
            script.onload = () => {
                if (!active) return;
                inspect();
                if (!mounted) deadline();
            };
            deadline();
            host.append(widget, script);
            container.replaceChildren(host);
        }

        // Strict Mode may clean up the first effect before this microtask runs.
        if (eager || attempt || typeof IntersectionObserver === 'undefined') {
            window.queueMicrotask(mount);
        } else {
            near = new IntersectionObserver(entries => {
                if (entries.some(entry => entry.isIntersecting)) mount();
            }, { rootMargin: '320px 0px' });
            near.observe(container);
        }
        return dispose;
    }, [scriptUrl, settings, title, eager, attempt]);

    function retry() {
        setPhase('loading');
        setAttempt(value => value + 1);
    }

    return { containerRef, phase, retry };
}
