// Rotate the same three candles around the waist so the two arcs stay balanced.
function CandleArc() {
    return (
        <>
            <path d="M49 3v25M62 5v26M75 10v27" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            <rect x="44" y="8" width="10" height="15" rx="1.75" />
            <rect x="57" y="10" width="10" height="16" rx="1.75" />
            <rect x="70" y="15" width="10" height="17" rx="1.75" />
        </>
    );
}

export function StockSenseMark({ size, monochrome = false }: { size: number; monochrome?: boolean }) {
    return (
        <svg
            aria-hidden="true"
            focusable="false"
            width={size}
            height={size}
            viewBox="0 0 96 96"
            fill="currentColor"
            className={monochrome ? "shrink-0" : "shrink-0 text-primary"}
        >
            <path d="M41 9C23 10 12 18 12 32c0 13 9 19 27 23l15 3c9 2 13 4 13 9s-5 7-12 8v12c18-1 29-9 29-23 0-13-9-19-27-23l-15-3c-9-2-13-4-13-9s5-7 12-8Z" />
            <CandleArc />
            <g transform="rotate(180 48 48)" className={monochrome ? undefined : "text-brand-teal"} fill="currentColor">
                <CandleArc />
            </g>
        </svg>
    );
}

export function StockSenseWordmark({ variant }: { variant: "header" | "auth" }) {
    return (
        <span className="inline-flex items-center gap-2 whitespace-nowrap font-bold tracking-tight text-foreground">
            <StockSenseMark size={variant === "auth" ? 40 : 32} />
            <span className={variant === "auth" ? "text-2xl min-[380px]:text-3xl" : "max-[370px]:sr-only text-lg lg:text-2xl"}>
                StockSense <span className="text-primary">AI</span>
            </span>
        </span>
    );
}
