import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { format } from 'date-fns';

interface Article {
  id: string;
  symbol: string;
  headline: string;
  publisher: string;
  publishedAt: number;
  summary: string | null;
  thumbnail: string | null;
  fullArticleLink: string;
  title: string;
  fullText: string | null;
  scrapeMethod: string | null;
  scrapeError: string | null;
}

export function ArticlePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [article, setArticle] = useState<Article | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    fetch(`/api/article/${id}`)
      .then(r => r.ok ? r.json() : r.json().then(d => Promise.reject(d.error)))
      .then(setArticle)
      .catch(e => setError(String(e)))
      .finally(() => setLoading(false));
  }, [id]);

  const goBack = () => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  };

  if (loading) {
    return (
      <div className="article-page">
        <div className="article-page__skeleton" aria-busy="true" aria-label="Loading article" />
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="article-page">
        <div className="article-page__error">
          <span>{error ?? 'Article not found.'}</span>
          <button className="article-page__back-btn" onClick={goBack}>← Back</button>
        </div>
      </div>
    );
  }

  const isSA = article.fullArticleLink?.includes('seekingalpha.com') || article.publisher === 'Seeking Alpha';
  const paragraphs = (article.fullText ?? '').split(/\n\n+/).filter(Boolean);

  return (
    <div className="article-page">
      <div className="article-page__inner">

        <button className="article-page__back-btn" onClick={goBack}>
          ← Back
        </button>

        {isSA && (
          <div className="article-page__sa-notice">
            Seeking Alpha integration is temporarily unavailable. Read the full article on their site.
          </div>
        )}

        {article.thumbnail && (
          <img
            className="article-page__hero"
            src={article.thumbnail}
            alt=""
            aria-hidden="true"
          />
        )}

        <header className="article-page__header">
          <div className="article-page__meta">
            <span className="article-page__symbol">{article.symbol}</span>
            <span className="article-page__publisher">{article.publisher}</span>
            <time className="article-page__date" dateTime={new Date(article.publishedAt).toISOString()}>
              {format(new Date(article.publishedAt), 'd MMM yyyy · HH:mm')}
            </time>
          </div>
          <h1 className="article-page__title">{article.title || article.headline}</h1>
          {article.summary && (
            <p className="article-page__summary">{article.summary}</p>
          )}
        </header>

        <div className="article-page__body">
          {paragraphs.length > 0 ? (
            paragraphs.map((p, i) => <p key={i}>{p}</p>)
          ) : (
            <div className="article-page__no-text">
              <p>Full text unavailable for this article.</p>
              <a
                href={article.fullArticleLink}
                target="_blank"
                rel="noopener noreferrer"
                className="article-page__source-link"
              >
                Read on {article.publisher} →
              </a>
            </div>
          )}
        </div>

        <footer className="article-page__footer">
          <a
            href={article.fullArticleLink}
            target="_blank"
            rel="noopener noreferrer"
            className="article-page__source-link"
          >
            View original on {article.publisher} →
          </a>
        </footer>

      </div>
    </div>
  );
}
