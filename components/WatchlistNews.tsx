import NewsList from "@/components/NewsList";

const WatchlistNews = ({ news }: WatchlistNewsProps) => {
  if (news.status !== 'available') {
    const message = {
      unavailable: 'News is temporarily unavailable.',
      stale: 'Only older stories are available.',
      empty: 'No recent stories were found.',
      rejected: 'No stories passed source and relevance checks.',
    };
    return <p className="text-sm text-muted-foreground">{message[news.status]}</p>;
  }

  return (
    <div className="watchlist-news text-sm text-muted-foreground">
      {news.source === 'fallback' && <p>Showing general market news instead of company stories.</p>}
      {news.source === 'fallback' && news.companyStatus === 'unavailable' && <p>Company news is temporarily unavailable.</p>}
      {news.partial && <p>Some company feeds are temporarily unavailable.</p>}
      <NewsList articles={news.articles} summaries />
    </div>
  );
};

export default WatchlistNews;

