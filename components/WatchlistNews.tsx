import { formatTimeAgo } from "@/lib/utils";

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
    <div className="watchlist-news">
      {news.source === 'fallback' && <p>Showing general market news instead of company stories.</p>}
      {news.source === 'fallback' && news.companyStatus === 'unavailable' && <p>Company news is temporarily unavailable.</p>}
      {news.partial && <p>Some company feeds are temporarily unavailable.</p>}
      {news.articles.map((article) => (
        <a
          key={article.id}
          href={article.url}
          target="_blank"
          rel="noopener noreferrer"
          className="news-item"
        >
          <span className="news-tag">
            {article.category?.toUpperCase() || "MARKET NEWS"}
            {article.companySymbols?.length ? ' · ' + article.companySymbols.join(', ') : ''}
          </span>
          <h3 className="news-title">{article.headline}</h3>
          <div className="news-meta">
            <time className="mr-2 text-xs" dateTime={new Date(article.datetime * 1000).toISOString()}>
              {formatTimeAgo(article.datetime)}
            </time>
            {article.source && (
              <span className="ml-auto text-xs text-muted-foreground">
                {article.source}
              </span>
            )}
          </div>
          <p className="news-summary">{article.summary}</p>
          <span className="news-cta">Read more →</span>
        </a>
      ))}
    </div>
  );
};

export default WatchlistNews;

