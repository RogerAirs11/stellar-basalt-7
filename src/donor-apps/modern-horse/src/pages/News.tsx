import '../news.css';
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Calendar, Clock, ExternalLink, MessageSquare, Newspaper, Search, Send, Tag, User, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { inputCls } from '../components/ui';
import { Page } from '../components/Shell';
import { go } from '../lib';
import { fetchContentComments, fetchContentPosts, submitContentComment, type LiveComment, type LivePost } from '../live';
import { cn } from '../utils/cn';

type KindKey = 'news' | 'article' | 'update' | 'other';

function kindKeyOf(raw: string): KindKey {
  const k = raw.trim().toLowerCase();
  if (k === 'news') return 'news';
  if (k === 'article' || k === 'feature' || k === 'guide') return 'article';
  if (k === 'update' || k === 'release' || k === 'changelog') return 'update';
  return 'other';
}

const LOCAL_HORSE_THUMBS = [
  '/images/horses/arabian-0.webp',
  '/images/horses/racing-0.webp',
  '/images/horses/turkoman-0.webp',
  '/images/horses/caspian-0.webp',
  '/images/horses/kurdish-0.webp',
  '/images/horses/arabian-2.webp',
  '/images/horses/racing-2.webp',
  '/images/horses/turkoman-2.webp',
  '/images/horses/arabian-4.webp',
  '/images/horses/racing-4.webp',
  '/images/horses/caspian-2.webp',
  '/images/horses/kurdish-2.webp',
] as const;

function fallbackCoverFor(postId: string): string {
  let h = 0;
  for (let i = 0; i < postId.length; i++) h = (h * 31 + postId.charCodeAt(i)) >>> 0;
  return LOCAL_HORSE_THUMBS[h % LOCAL_HORSE_THUMBS.length]!;
}

function readingMinutes(text: string): number {
  return Math.max(1, Math.round(text.trim().split(/\s+/).filter(Boolean).length / 190));
}

function ArticleBody({ value }: { value: string }) {
  const blocks = value.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <div className="news-prose">
      {blocks.map((block, index) => {
        const img = block.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
        if (img) {
          return (
            <figure key={index} className="news-figure">
              <img src={img[2]} alt={img[1]} loading="lazy" />
              {img[1] && <figcaption>{img[1]}</figcaption>}
            </figure>
          );
        }
        if (block.startsWith('> ')) {
          const lines = block.split('\n');
          return (
            <blockquote key={index} dir="auto" className="news-quote">
              {lines.map((line, i) => (
                <React.Fragment key={i}>
                  {line.replace(/^> ?/, '')}
                  {i < lines.length - 1 && <br />}
                </React.Fragment>
              ))}
            </blockquote>
          );
        }
        if (block.startsWith('### ')) return <h4 key={index} dir="auto" className="news-h4">{block.slice(4)}</h4>;
        if (block.startsWith('## ')) return <h3 key={index} dir="auto" className="news-h3">{block.slice(3)}</h3>;
        if (block.startsWith('# ')) return <h2 key={index} dir="auto" className="news-h2">{block.slice(2)}</h2>;
        const lines = block.split('\n');
        if (lines.every((line) => /^[-*] /.test(line))) {
          return (
            <ul key={index} className="news-ul" dir="auto">
              {lines.map((line, i) => <li key={i}>{line.replace(/^[-*] /, '')}</li>)}
            </ul>
          );
        }
        return (
          <p key={index} dir="auto">
            {lines.map((line, i) => (
              <React.Fragment key={i}>
                {line}
                {i < lines.length - 1 && <br />}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function CommentsPanel({ postId, kindKey }: { postId: string; kindKey: KindKey }) {
  const { tx, n, lang, date } = useI18n();
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true); setComments([]); setNotice(''); setError('');
    fetchContentComments(postId).then((rows) => {
      if (alive) { setComments(rows); setLoading(false); }
    }).catch(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [postId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setNotice('');
    if (name.trim().length < 2 || body.trim().length < 3) {
      setError(tx('Please enter your name and a comment.', 'لطفاً نام و متن دیدگاه خود را وارد کنید.'));
      return;
    }
    setBusy(true);
    const res = await submitContentComment(postId, { author_name: name.trim(), body: body.trim(), locale: lang === 'en' ? 'en' : 'fa' });
    setBusy(false);
    if (!res.ok) { setError(res.error || tx('Could not submit comment.', 'ارسال دیدگاه ناموفق بود.')); return; }
    setBody('');
    setNotice(tx('Your comment was submitted and will appear after editorial approval.', 'دیدگاه شما ثبت شد و پس از تأیید تحریریه نمایش داده می‌شود.'));
  };

  return (
    <section className="news-comments" data-kind={kindKey} aria-label={tx('Reader comments', 'دیدگاه خوانندگان')}>
      <div className="news-comments-head">
        <h3>
          <MessageSquare className="h-4 w-4 shrink-0" />
          <span>{tx('Reader comments', 'دیدگاه خوانندگان')}</span>
          <span className="news-comments-count tabular-nums">{n(comments.length)}</span>
        </h3>
        <span className="news-comments-note">{tx('Moderated before publication', 'پیش از انتشار توسط تحریریه بررسی می‌شود')}</span>
      </div>
      {loading ? (
        <div className="news-comments-empty">{tx('Loading comments…', 'در حال بارگذاری دیدگاه‌ها…')}</div>
      ) : comments.length === 0 ? (
        <div className="news-comments-empty">{tx('Be the first to share your view on this report.', 'نخستین کسی باشید که دیدگاه خود را درباره این گزارش می‌نویسد.')}</div>
      ) : (
        <ul className="news-comments-list">
          {comments.map((c) => (
            <li key={c.id} className="news-comment-item">
              <span className="news-comment-avatar" aria-hidden="true">{c.author_name.trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="font-bold text-fg-navy-900">{c.author_name}</strong>
                  <span className="text-[11px] tabular-nums text-fg-navy-500">{c.created_at ? date(c.created_at, 'short') : ''}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-fg-navy-700" dir="auto">{c.body}</p>
                {c.likes > 0 && <div className="mt-1.5 text-[11px] font-bold tabular-nums news-accent-text">▲ {n(c.likes)}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={send} className="news-comment-form">
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={tx('Your name', 'نام شما')} className={cn(inputCls, 'min-w-[180px] flex-1')} />
          <button type="submit" disabled={busy || body.trim().length < 3} className="news-comment-submit">
            <Send className="h-3.5 w-3.5" />
            <span>{busy ? tx('Sending…', 'در حال ارسال…') : tx('Post comment', 'ارسال دیدگاه')}</span>
          </button>
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} placeholder={tx('Write a factual, respectful comment…', 'دیدگاه خود را بنویسید…')} className={cn(inputCls, 'w-full')} />
        {notice && <p className="rounded-lg border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">{notice}</p>}
        {error && <p className="rounded-lg border border-red-300/70 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">{error}</p>}
      </form>
    </section>
  );
}

function NewsSkeleton() {
  return (
    <div className="news-split" aria-busy="true">
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1 pb-1">
          <div className="h-3 w-24 animate-pulse rounded bg-surface-2" />
          <div className="eq-loader-track w-28" aria-hidden="true" />
        </div>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="flex gap-2.5 rounded-lg border border-line bg-surface p-2">
            <div className="h-[72px] w-24 shrink-0 animate-pulse rounded-md bg-surface-2" />
            <div className="min-w-0 flex-1 space-y-2 py-1">
              <div className="h-2.5 w-20 animate-pulse rounded bg-surface-2" />
              <div className="h-3.5 w-full animate-pulse rounded bg-surface-2" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-surface-2" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-hidden rounded-xl border border-line bg-surface lg:block">
        <div className="h-60 animate-pulse bg-surface-2" />
        <div className="space-y-3 p-5">
          <div className="h-4 w-3/4 animate-pulse rounded bg-surface-2" />
          <div className="h-3 w-full animate-pulse rounded bg-surface-2" />
          <div className="h-3 w-5/6 animate-pulse rounded bg-surface-2" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-surface-2" />
        </div>
      </div>
    </div>
  );
}

export function NewsPage({ sel }: { sel: string | null }) {
  const { tx, tr, n, date } = useI18n();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [posts, setPosts] = useState<LivePost[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [liveFailed, setLiveFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setLiveFailed(false);
    let live = true;
    (async () => {
      const res = await fetchContentPosts(40, 0);
      if (!live) return;
      if (res) { setPosts(res.posts); setTotal(res.total); } else setLiveFailed(true);
    })();
    return () => { live = false; };
  }, [attempt]);

  const loadMore = async () => {
    if (!posts || loadingMore || posts.length >= total) return;
    setLoadingMore(true);
    const res = await fetchContentPosts(40, posts.length);
    setLoadingMore(false);
    if (res) {
      setPosts((prev) => {
        const seen = new Set((prev ?? []).map((p) => p.id));
        return [...(prev ?? []), ...res.posts.filter((p) => !seen.has(p.id))];
      });
      setTotal(res.total);
    }
  };

  const kindCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of posts ?? []) m.set(p.kind, (m.get(p.kind) ?? 0) + 1);
    return m;
  }, [posts]);

  const liveList = useMemo(() => {
    if (!posts) return [];
    const s = q.trim().toLowerCase();
    return posts.filter((p) =>
      (cat === 'all' || p.kind === cat) &&
      (!s ||
        p.title.en.toLowerCase().includes(s) ||
        p.title.fa.includes(s) ||
        tr(p.summary).toLowerCase().includes(s) ||
        p.tags.some((t) => t.toLowerCase().includes(s)))
    );
  }, [posts, q, cat, tr]);

  const usingLive = posts !== null;
  const curLive = liveList.find((x) => x.id === sel) || liveList[0];
  const curKind = curLive ? kindKeyOf(curLive.kind) : 'news';
  const kinds = useMemo(() => [...new Set((posts ?? []).map((x) => x.kind))], [posts]);
  const kindLabel = (k: string) => ({
    news: tx('News', 'خبر'),
    article: tx('Article', 'مقاله'),
    update: tx('Update', 'به‌روزرسانی'),
    analysis: tx('Analysis', 'تحلیل'),
    research: tx('Research', 'پژوهش'),
  }[k.toLowerCase()] || k);

  const hasSel = Boolean(sel);
  const curCover = curLive ? (curLive.cover || fallbackCoverFor(curLive.id)) : '';
  const curHasCustomCover = Boolean(curLive?.cover);
  const related = useMemo(() => {
    if (!curLive) return [];
    const sameKind = liveList.filter((x) => x.kind === curLive.kind && x.id !== curLive.id);
    const fill = sameKind.length >= 3 ? sameKind : [...sameKind, ...liveList.filter((x) => x.id !== curLive.id && x.kind !== curLive.kind)];
    return fill.slice(0, 3);
  }, [liveList, curLive]);

  return (
    <Page
      phase="news"
      fill
      hideHeadDesktop
      title={tx('News & Articles', 'اخبار و مقالات')}
      subtitle={usingLive ? tx(`${n(total)} published items`, `${n(total)} مطلب منتشرشده`) : tx('Equestrian reports & updates', 'گزارش‌ها و اطلاعیه‌های صنعت اسب')}
      toolbar={
        <div className="news-toolbar">
          <div className="news-search-wrap">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-navy-400" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tx('Search headlines, topics, tags…', 'جست‌وجو در تیترها، موضوعات و برچسب‌ها…')}
              className="news-search-input"
            />
            {q && (
              <button type="button" onClick={() => setQ('')} className="news-search-clear" aria-label={tx('Clear search', 'پاک کردن جست‌وجو')}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="news-filter-row hide-scroll" role="tablist" aria-label={tx('Content categories', 'دسته‌بندی مطالب')}>
            <button
              type="button"
              role="tab"
              aria-selected={cat === 'all'}
              data-kind="all"
              onClick={() => setCat('all')}
              className={cn('news-cat-chip', cat === 'all' && 'active')}
            >
              <span>{tx('All', 'همه')}</span>
              {usingLive && <b className="tabular-nums">{n(total)}</b>}
            </button>
            {kinds.map((k) => {
              const kk = kindKeyOf(k);
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={cat === k}
                  data-kind={kk}
                  onClick={() => setCat(k)}
                  className={cn('news-cat-chip', cat === k && 'active')}
                >
                  <i className="news-cat-dot" aria-hidden="true" />
                  <span>{kindLabel(k)}</span>
                  <b className="tabular-nums">{n(kindCounts.get(k) ?? 0)}</b>
                </button>
              );
            })}
          </div>
          {usingLive && (
            <div className="news-toolbar-stat hidden xl:flex">
              <span className="tabular-nums">{n(liveList.length)}</span>
              <small>{q || cat !== 'all' ? tx('shown', 'نمایش') : tx('loaded', 'مطلب')}</small>
            </div>
          )}
        </div>
      }
    >
      <div className="news-shell lg:h-full">
        {usingLive ? (
          <div className="news-split lg:h-full">
            <aside className={cn('news-feed thin-scroll', hasSel && 'max-lg:hidden')} aria-label={tx('Newsroom feed', 'فهرست اخبار')}>
              <ul className="space-y-1.5">
                {liveList.map((x, i) => {
                  const kk = kindKeyOf(x.kind);
                  const active = curLive?.id === x.id;
                  const thumb = x.cover || fallbackCoverFor(x.id);
                  const mins = readingMinutes(tr(x.body));
                  return (
                    <li key={x.id}>
                      <a
                        href={`#/news?n=${x.id}`}
                        aria-current={active ? 'true' : undefined}
                        data-kind={kk}
                        className={cn('news-card', active && 'active')}
                        style={{ animationDelay: `${Math.min(i, 10) * 20}ms` }}
                      >
                        <div className="news-card-thumb">
                          <img src={thumb} alt="" loading="lazy" />
                          {!x.cover && <span className="news-thumb-scrim" aria-hidden="true" />}
                        </div>
                        <div className="news-card-body">
                          <div className="news-card-meta">
                            <span className="news-kind-pill" data-kind={kk}>
                              <i className="news-cat-dot" aria-hidden="true" />
                              {kindLabel(x.kind)}
                            </span>
                            {x.publishedAt && <span className="news-card-date tabular-nums">{date(x.publishedAt)}</span>}
                          </div>
                          <h3 className="news-card-title">{tr(x.title)}</h3>
                          <div className="news-card-foot">
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Clock className="h-3 w-3 opacity-70" />
                              {n(mins)} {tx('min', 'دقیقه')}
                            </span>
                            {x.author && <span className="truncate">{x.author}</span>}
                          </div>
                        </div>
                      </a>
                    </li>
                  );
                })}
                {!liveList.length && (
                  <li className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-fg-navy-500">
                    {tx('No published items match your filter.', 'مطلبی با این فیلتر یافت نشد.')}
                  </li>
                )}
              </ul>
              {posts.length < total && (
                <button type="button" onClick={loadMore} disabled={loadingMore} className="news-load-more">
                  {loadingMore
                    ? tx('Loading more…', 'در حال بارگذاری…')
                    : tx(`Load more (${n(posts.length)} / ${n(total)})`, `نمایش بیشتر (${n(posts.length)} از ${n(total)})`)}
                </button>
              )}
            </aside>

            <div className={cn('news-reader-pane thin-scroll', !hasSel && 'max-lg:hidden')}>
              <button type="button" onClick={() => go('/news')} className="news-mobile-back lg:hidden">
                <span className="rtl:rotate-180">‹</span>
                <span>{tx('Back to feed', 'بازگشت به فهرست اخبار')}</span>
              </button>

              {curLive ? (
                <article key={curLive.id} data-kind={curKind} className="news-article animate-enter">
                  <header className={cn('news-article-hero', curHasCustomCover ? 'has-cover' : 'has-fallback')}>
                    <img src={curCover} alt="" className="news-article-cover" />
                    <div className="news-article-scrim" aria-hidden="true" />
                    <div className="news-article-hero-inner">
                      <span className="news-hero-badge" data-kind={curKind}>
                        <i className="news-cat-dot" aria-hidden="true" />
                        {kindLabel(curLive.kind)}
                      </span>
                      <h2 className="news-article-title" dir="auto">{tr(curLive.title)}</h2>
                    </div>
                  </header>

                  <div className="news-article-metabar">
                    {curLive.author && (
                      <span className="news-meta-item">
                        <User className="h-3.5 w-3.5 shrink-0" />
                        <span>{curLive.author}</span>
                      </span>
                    )}
                    {curLive.publishedAt && (
                      <span className="news-meta-item tabular-nums">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>{date(curLive.publishedAt, 'long')}</span>
                      </span>
                    )}
                    <span className="news-meta-item tabular-nums">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>{n(readingMinutes(tr(curLive.body)))} {tx('min read', 'دقیقه مطالعه')}</span>
                    </span>
                    <span className="news-meta-item ms-auto hidden sm:inline-flex">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" />
                      <span>{kindLabel(curLive.kind)}</span>
                    </span>
                  </div>

                  <div className="news-article-content">
                    {tr(curLive.summary) && (
                      <div className="news-summary-box" dir="auto">
                        <span className="news-summary-label">{tx('Key takeaway', 'چکیده گزارش')}</span>
                        <p>{tr(curLive.summary)}</p>
                      </div>
                    )}

                    <ArticleBody value={tr(curLive.body)} />

                    {curLive.tags.length > 0 && (
                      <div className="news-tags-box">
                        <span className="news-subzone-label">
                          <Tag className="h-3.5 w-3.5" />
                          {tx('Topics', 'برچسب‌ها')}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {curLive.tags.slice(0, 10).map((tag) => (
                            <button key={tag} type="button" onClick={() => setQ(tag)} className="news-tag-chip">#{tag}</button>
                          ))}
                        </div>
                      </div>
                    )}

                    {curLive.sources.length > 0 && (
                      <div className="news-sources-box">
                        <div className="news-subzone-label text-amber-800 dark:text-amber-300">
                          <ExternalLink className="h-3.5 w-3.5" />
                          {tx('Sources & references', 'منابع و ارجاعات')}
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {curLive.sources.map((src, idx) => (
                            <li key={src.url}>
                              <a href={src.url} target="_blank" rel="noopener noreferrer" className="news-source-link">
                                <span className="news-source-idx tabular-nums">{n(idx + 1)}</span>
                                <span className="min-w-0 flex-1 truncate">{src.title}</span>
                                <ExternalLink className="h-3 w-3 shrink-0 opacity-65" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {related.length > 0 && (
                      <section className="news-related" aria-label={tx('More from the newsroom', 'مطالب مرتبط')}>
                        <div className="news-subzone-label mb-2.5">
                          <Newspaper className="h-3.5 w-3.5" />
                          {tx('More from the newsroom', 'ادامه خواندن در این بخش')}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {related.map((x) => {
                            const rk = kindKeyOf(x.kind);
                            return (
                              <a key={x.id} href={`#/news?n=${x.id}`} data-kind={rk} className="news-related-card">
                                <div className="news-related-thumb">
                                  <img src={x.cover || fallbackCoverFor(x.id)} alt="" loading="lazy" />
                                </div>
                                <div className="p-2">
                                  <span className="news-kind-pill" data-kind={rk}>
                                    <i className="news-cat-dot" aria-hidden="true" />
                                    {kindLabel(x.kind)}
                                  </span>
                                  <div className="mt-1 line-clamp-2 text-[12px] font-bold leading-snug text-fg-navy-900">{tr(x.title)}</div>
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    <CommentsPanel postId={curLive.id} kindKey={curKind} />
                  </div>
                </article>
              ) : (
                <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-fg-navy-500">
                  {tx('Select a report from the feed to read.', 'یک گزارش از فهرست برای مطالعه انتخاب کنید.')}
                </div>
              )}
            </div>
          </div>
        ) : liveFailed ? (
          <section className="flex flex-col items-start gap-3 rounded-xl border border-rose-300/70 bg-rose-50/70 p-5 text-sm text-rose-900" role="status">
            <p className="font-semibold">{tx('Published news is temporarily unavailable.', 'اخبار منتشرشده موقتاً در دسترس نیست.')}</p>
            <button type="button" className="rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-rose-800" onClick={() => setAttempt((x) => x + 1)}>
              {tx('Try again', 'تلاش دوباره')}
            </button>
          </section>
        ) : (
          <NewsSkeleton />
        )}
      </div>
    </Page>
  );
}
