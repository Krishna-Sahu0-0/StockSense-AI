export default function LoadingRows({ label, rows = 3 }: { label: string; rows?: number }) {
    return (
        <div role="status" className="min-w-0 py-3 text-sm text-muted-foreground">
            {label}
            <div aria-hidden className="mt-3 divide-y motion-safe:animate-pulse">
                {Array.from({ length: rows }, (_, index) => (
                    <div key={index} className="flex min-h-20 items-center justify-between gap-4">
                        <div className="w-2/3 space-y-2">
                            <div className="h-4 w-3/4 rounded bg-muted" />
                            <div className="h-3 rounded bg-muted" />
                        </div>
                        <div className="h-6 w-1/5 rounded bg-muted" />
                    </div>
                ))}
            </div>
        </div>
    );
}
