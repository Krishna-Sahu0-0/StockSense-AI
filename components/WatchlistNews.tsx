import { formatTimeAgo } from "@/lib/utils";

const WatchlistNews = ({ news }: WatchlistNewsProps) => {
  if (news.status !== 'available') {
    const message = {
      unavailable: 'News is temporarily unavailable.',
      stale: 'Only older stories are available.',
      empty: 'No recent stories were found.',
    };
    return <p className="text-sm text-gray-400">{message[news.status]}</p>;
  }

  return (
    <div className="watchlist-news">
      {news.source === 'fallback' && <p>Showing general market news instead of company stories.</p>}
      {news.partial && <p>Some stories could not be loaded.</p>}
      {news.articles.map((article) => (
        <a
          key={article.id}
          href={article.url}
          target="_blank"
          rel="noreferrer"
          className="news-item"
        >
          <span className="news-tag">
            {article.category?.toUpperCase() || "MARKET NEWS"}
          </span>
          <h3 className="news-title">{article.headline}</h3>
          <div className="news-meta">
            <span className="mr-2 text-xs">
              {formatTimeAgo(article.datetime)}
            </span>
            {article.source && (
              <span className="ml-auto text-xs text-gray-500">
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

