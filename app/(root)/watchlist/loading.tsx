export default function LoadingWatchlist() {
  return (
    <div role="status" className="space-y-4">
      <p className="py-2 text-lg font-semibold">Loading your watchlist and alerts…</p>
      <div aria-hidden className="panel divide-y motion-safe:animate-pulse">
        {[1, 2, 3].map(row => (
          <div key={row} className="flex justify-between p-5">
            <div className="h-10 w-1/3 rounded-md bg-muted" />
            <div className="h-10 w-1/4 rounded-md bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
