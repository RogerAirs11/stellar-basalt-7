import React, { useEffect, useMemo, useState } from 'react';
import { Clock, ExternalLink, MessageSquare, Newspaper, Search, Send, Tag, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { Chip, Pill, Split, inputCls } from '../components/ui';
import { Page } from '../components/Shell';
import { PHASE } from '../theme';
import { go } from '../lib';
import { fetchContentComments, fetchContentPosts, submitContentComment, type LiveComment, type LivePost } from '../live';
import { cn } from '../utils/cn';

function ArticleBody({ value }: { value: string }) {
  const blocks = value.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  return (
    <div className="mt-4 max-w-3xl space-y-3.5 text-[15px] leading-relaxed text-fg-navy-800">
      {blocks.map((block, index) => {
        const img = block.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
        if (img) {
          return (
            <figure key={index} className="my-4 overflow-hidden rounded-xl border border-line bg-surface-2/60">
              <img src={img[2]} alt={img[1]} loading="lazy" className="max-h-[380px] w-full object-cover" />
              {img[1] && <figcaption className="px-3 py-2 text-xs text-fg-navy-500">{img[1]}</figcaption>}
            </figure>
          );
        }
        if (block.startsWith('> ')) {
          return (
            <blockquote key={index} dir="auto" className="rounded-e-xl border-s-4 border-sky-500 bg-sky-50/70 px-3.5 py-2.5 text-[14px] italic text-fg-navy-700 dark:bg-sky-950/30">
              {block.split('\n').map((line, i) => <span key={i}>{line.replace(/^> ?/, '')}{i < block.split('\n').length - 1 && <br />}</span>)}
            </blockquote>
          );
        }
        if (block.startsWith('### ')) return <h4 key={index} className="pt-2 font-display text-base font-bold text-fg-navy-900">{block.slice(4)}</h4>;
        if (block.startsWith('## ')) return <h3 key={index} className="pt-2 font-display text-lg font-bold text-fg-navy-900">{block.slice(3)}</h3>;
        if (block.startsWith('# ')) return <h2 key={index} className="pt-2 font-display text-xl font-bold text-fg-navy-900">{block.slice(2)}</h2>;
        const lines = block.split('\n');
        if (lines.every((line) => /^[-*] /.test(line))) {
          return <ul key={index} className="list-disc space-y-1 ps-5">{lines.map((line, i) => <li key={i}>{line.replace(/^[-*] /, '')}</li>)}</ul>;
        }
        return <p key={index} dir="auto">{lines.map((line, i) => <React.Fragment key={i}>{line}{i < lines.length - 1 && <br />}</React.Fragment>)}</p>;
      })}
    </div>
  );
}

function CommentsPanel({ postId }: { postId: string }) {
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
    fetchContentComments(postId).then((rows) => { if (alive) { setComments(rows); setLoading(false); } }).catch(() => { if (alive) setLoading(false); });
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
    <section className="mt-6 rounded-2xl border border-line bg-surface-2/50 p-4" aria-label={tx('Reader comments', 'دیدگاه خوانندگان')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-fg-navy-900">
          <MessageSquare className="h-4 w-4 text-fg-sky-600" />
          {tx('Reader comments', 'دیدگاه خوانندگان')}
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-fg-sky-800">{n(comments.length)}</span>
        </h3>
        <span className="text-[11px] text-fg-navy-500">{tx('Moderated before publication', 'پیش از انتشار بررسی می‌شود')}</span>
      </div>
      {loading ? (
        <p className="py-3 text-xs text-fg-navy-500">{tx('Loading comments…', 'در حال بارگذاری دیدگاه‌ها…')}</p>
      ) : comments.length === 0 ? (
        <p className="py-3 text-xs text-fg-navy-500">{tx('Be the first to share your view on this report.', 'نخستین کسی باشید که دیدگاه خود را درباره این خبر می‌نویسد.')}</p>
      ) : (
        <ul className="mb-4 space-y-2.5">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 rounded-xl border border-line bg-surface p-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sky-100 text-xs font-extrabold text-fg-sky-800" aria-hidden="true">{c.author_name.trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <strong className="font-bold text-fg-navy-900">{c.author_name}</strong>
                  <span className="text-[11px] text-fg-navy-500">{c.created_at ? date(c.created_at, 'short') : ''}</span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-fg-navy-700" dir="auto">{c.body}</p>
                {c.likes > 0 && <div className="mt-1 text-[11px] font-semibold text-fg-sky-700">▲ {n(c.likes)}</div>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={send} className="space-y-2 border-t border-line pt-3">
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={tx('Your name', 'نام شما')} className={cn(inputCls, 'min-w-[180px] flex-1')} />
          <button type="submit" disabled={busy || body.trim().length < 3} className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-50">
            <Send className="h-3.5 w-3.5" />
            {busy ? tx('Sending…', 'در حال ارسال…') : tx('Post comment', 'ارسال دیدگاه')}
          </button>
        </div>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} placeholder={tx('Write a factual, respectful comment…', 'دیدگاه خود را بنویسید…')} className={cn(inputCls, 'w-full')} />
        {notice && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800" role="status">{notice}</p>}
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700" role="alert">{error}</p>}
      </form>
    </section>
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

  const liveList = useMemo(() => {
    if (!posts) return [];
    const s = q.trim().toLowerCase();
    return posts.filter((p) => (cat === 'all' || p.kind === cat) && (!s || p.title.en.toLowerCase().includes(s) || p.title.fa.includes(s) || tr(p.summary).toLowerCase().includes(s) || p.tags.some((t) => t.toLowerCase().includes(s))));
  }, [posts, q, cat, tr]);

  const usingLive = posts !== null;
  const curLive = liveList.find((x) => x.id === sel) || liveList[0];
  const kinds = [...new Set((posts ?? []).map((x) => x.kind))];
  const name = (k: string) => ({ news: tx('News', 'خبر'), article: tx('Article', 'مقاله'), update: tx('Update', 'به‌روزرسانی') }[k] || k);

  return (
    <Page phase="news" fill title={tx('News, Articles & Community', 'اخبار، مقالات و دیدگاه‌ها')} subtitle={usingLive ? tx(`${n(total)} published equestrian reports, features & updates — live with reader comments.`, `${n(total)} خبر، گزارش و مقاله منتشرشده صنعت اسب ایران همراه با دیدگاه خوانندگان.`) : tx('Announcements from the registry, federation and genetics lab.', 'اطلاعیه‌های ثبت، فدراسیون و صنعت اسب.')}
      toolbar={
        <div className="panel flex flex-wrap items-center gap-2 p-2">
          <div className="relative min-w-[170px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('Search news, cities, breeds…', 'جست‌وجو در اخبار، شهرها، نژادها…')} className={cn(inputCls, 'ps-9')} />
            {q && <button onClick={() => setQ('')} className="absolute end-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-navy-400 hover:bg-surface-2" aria-label="Clear"><X className="h-3.5 w-3.5" /></button>}
          </div>
          <div className="hide-scroll flex gap-1.5 overflow-x-auto">
            <Chip phase="news" active={cat === 'all'} onClick={() => setCat('all')}>{tx('All', 'همه')}</Chip>
            {kinds.map((k) => <Chip key={k} phase="news" active={cat === k} onClick={() => setCat(k)}>{name(k)}</Chip>)}
          </div>
        </div>
      }
    >
      {usingLive ? (
        <Split hasSel={!!sel} onBack={() => go('/news')} listW="lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(0,480px)_minmax(0,1fr)]"
          list={
            <div className="space-y-2">
              <ul className="space-y-1.5">
                {liveList.map((x, i) => {
                  const ph = PHASE.news;
                  return (
                    <li key={x.id}>
                      <a href={`#/news?n=${x.id}`} aria-current={curLive?.id === x.id} className={cn('flex gap-2.5 rounded-xl border p-1.5 transition-all', curLive?.id === x.id ? cn('bg-surface shadow-md', ph.border) : 'border-transparent bg-surface/60 hover:border-line hover:bg-surface')} style={{ animation: `enter .3s ${Math.min(i, 12) * 25}ms both` }}>
                        {x.cover ? <img src={x.cover} alt="" loading="lazy" className="h-[68px] w-24 shrink-0 rounded-lg object-cover" /> : <span className={cn('grid h-[68px] w-24 shrink-0 place-items-center rounded-lg', ph.soft)}><Newspaper className={cn('h-6 w-6', ph.text)} /></span>}
                        <span className="min-w-0 flex-1 leading-tight">
                          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider"><span className={cn('h-2 w-2 rounded-full', ph.dot)} /><span className={ph.text}>{name(x.kind)}</span><span className="font-medium normal-case tracking-normal text-navy-400">· {x.publishedAt ? date(x.publishedAt) : ''}</span></span>
                          <span className="mt-0.5 line-clamp-2 text-[13px] font-bold text-fg-navy-900">{tr(x.title)}</span>
                        </span>
                      </a>
                    </li>
                  );
                })}
                {!liveList.length && <li className="panel p-8 text-center text-sm text-fg-navy-500">{tx('No news found', 'خبری یافت نشد')}</li>}
              </ul>
              {posts.length < total && (
                <button type="button" onClick={loadMore} disabled={loadingMore} className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-bold text-fg-sky-700 transition hover:bg-surface-2">
                  {loadingMore ? tx('Loading more…', 'در حال بارگذاری…') : tx(`Load more (${n(posts.length)} / ${n(total)})`, `نمایش بیشتر (${n(posts.length)} از ${n(total)})`)}
                </button>
              )}
            </div>
          }
          detail={curLive ? (
            <article key={curLive.id} className="panel animate-enter overflow-hidden">
              <div className={cn('relative', curLive.cover ? 'h-56 sm:h-72' : 'h-24')}>
                {curLive.cover && <img src={curLive.cover} alt="" className="h-full w-full object-cover" />}
                {!curLive.cover && <div className={cn('h-full w-full', PHASE.news.soft)} />}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
                <div className="absolute inset-x-4 bottom-3 text-white [text-shadow:0_1px_10px_rgb(0_0_0/.7)]">
                  <Pill tone="sky" className="mb-1.5 !bg-surface/95">{name(curLive.kind)}</Pill>
                  <h2 className="font-display text-xl font-semibold leading-tight sm:text-3xl">{tr(curLive.title)}</h2>
                </div>
              </div>
              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line pb-3 text-xs text-fg-navy-500">
                  {curLive.author && <span className="flex items-center gap-1.5"><Newspaper className="h-3.5 w-3.5" />{curLive.author}</span>}
                  {curLive.publishedAt && <span>{date(curLive.publishedAt, 'long')}</span>}
                  <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{n(Math.max(1, Math.round(tr(curLive.body).split(/\s+/).length / 200)))} {tx('min read', 'دقیقه مطالعه')}</span>
                </div>
                {tr(curLive.summary) && <p className="mt-3 rounded-xl border border-sky-200/60 bg-sky-50/50 p-3.5 text-[13px] font-semibold leading-relaxed text-fg-navy-800 dark:border-sky-900/50 dark:bg-sky-950/25">{tr(curLive.summary)}</p>}
                <ArticleBody value={tr(curLive.body)} />
                {curLive.tags.length > 0 && (
                  <div className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                    <Tag className="h-3.5 w-3.5 text-fg-navy-400" />
                    {curLive.tags.slice(0, 8).map((tag) => (
                      <button key={tag} type="button" onClick={() => setQ(tag)} className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-fg-navy-600 transition hover:bg-sky-100 hover:text-fg-sky-800">#{tag}</button>
                    ))}
                  </div>
                )}
                {curLive.sources.length > 0 && (
                  <div className="mt-4 rounded-xl border border-line bg-surface-2/40 p-3">
                    <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-fg-navy-500">{tx('Sources & references', 'منابع و ارجاعات')}</div>
                    <ul className="space-y-1">
                      {curLive.sources.map((src) => (
                        <li key={src.url}><a href={src.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg-sky-700 hover:underline"><ExternalLink className="h-3 w-3 shrink-0" /><span>{src.title}</span></a></li>
                      ))}
                    </ul>
                  </div>
                )}
                <CommentsPanel postId={curLive.id} />
                <div className="mt-5 flex flex-wrap gap-2">
                  {liveList.filter((x) => x.kind === curLive.kind && x.id !== curLive.id).slice(0, 3).map((x) => (
                    <a key={x.id} href={`#/news?n=${x.id}`} className="rounded-lg bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg-navy-700 transition hover:bg-slate-200">{tr(x.title)}</a>
                  ))}
                </div>
              </div>
            </article>
          ) : <div className="panel grid place-items-center p-8 text-sm text-fg-navy-500">…</div>}
        />
      ) : (
        <section className="panel p-4" role="status">
          {liveFailed ? (<><p>{tx('Published news is unavailable.', 'اخبار منتشرشده در دسترس نیست.')}</p><button className="mt-2 min-h-11 rounded-lg bg-sky-600 px-3 text-xs font-bold text-white" onClick={() => setAttempt((x) => x + 1)}>{tx('Try again', 'تلاش دوباره')}</button></>) : tx('Loading published news…', 'در حال بارگذاری اخبار…')}
        </section>
      )}
    </Page>
  );
}
