import React, { type ReactNode } from "react";
import type { HorseRacingResponse, RacingResultRecord } from "../contracts/platform";
import { parseRacePrizes, formatPrizeToman } from "./racingLabels";
import {
  finishPosition,
  formatFinishTime,
  isPendingResult,
  raceBadges,
  raceContext,
  raceDigits,
  raceInteger,
  raceNumber,
  racePrizeSummary,
  startStatus,
  type RaceContext,
  type RacingCalendar,
  type RacingLocale,
} from "./racingPresentation";
import type { HorseSection } from "./useHorseSection";
import "./racing-record.css";

const copy = (locale: RacingLocale) => (en: string, fa: string) => locale === "fa" ? fa : en;

export function RaceHeading({ race, locale, calendar, showPrizes = false }: { race: RaceContext; locale: RacingLocale; calendar?: RacingCalendar; showPrizes?: boolean }) {
  const context = raceContext(race, locale, calendar);
  const badges = raceBadges(race, locale);
  const prizeSummary = showPrizes ? racePrizeSummary(race.prizes, locale) : null;
  const L = copy(locale);
  return <>
    <b dir="auto">{context.meeting || L("Race meeting", "میدان کورس")}</b>
    <span className="race-meta">
      {context.date && <time dateTime={context.date.iso} dir="ltr" title={L("Meeting date in the archive", "تاریخ جلسه در آرشیو")}>{context.date.text}</time>}
      {context.distance && <bdi>{context.distance}</bdi>}
    </span>
    {badges.length > 0 && <span className="race-badges">{badges.map(b => <span key={b.key} className="race-badge" data-tone={b.tone ?? "neutral"}>{b.label}</span>)}</span>}
    {context.className && <span className="race-class"><span>{L("Class / conditions", "کلاس / شرایط")}: </span><bdi>{context.className}</bdi></span>}
    {prizeSummary && <span className="race-prize">{prizeSummary}</span>}
  </>;
}

export function RacePrizeTable({ prizesJson, locale }: { prizesJson: string | null | undefined; locale: RacingLocale }) {
  const entries = parseRacePrizes(prizesJson);
  if (!entries.length) return null;
  const L = copy(locale);
  return <section className="race-prizes" aria-label={L("Prize breakdown", "جدول جوایز")}>
    <h3>{L("Prize breakdown", "جدول جوایز")}</h3>
    <ol className="race-prize-list">
      {entries.map(entry => <li key={entry.rank}><span>{L(`Place ${entry.rank}`, `مقام ${raceDigits(entry.rank, locale)}`)}</span><b>{formatPrizeToman(entry.amount, locale)}</b></li>)}
    </ol>
  </section>;
}

export function RacingEntries({ rows, locale, calendar, raceHref, horseHref }: {
  rows: RacingResultRecord[];
  locale: RacingLocale;
  calendar?: RacingCalendar;
  /** Provide horseHref on a race card; otherwise show meeting details per row. */
  raceHref?: (id: string) => string;
  horseHref?: (id: string) => string;
}) {
  const L = copy(locale);
  const entryNumber = (value: number) => raceDigits(value, locale);
  const decimal = (input: unknown, allowZero = false) => {
    const n = raceNumber(input);
    if (n === null || (!allowZero && n === 0)) return null;
    const value = entryNumber(n);
    return locale === "fa" ? value.replace(".", "٫") : value;
  };
  const kilos = (input: unknown) => {
    const n = decimal(input);
    return n === null ? null : `${n} ${L("kg", "کیلوگرم")}`;
  };
  const finalized = rows.filter(row => startStatus(row) === "started" && !isPendingResult(row));
  const pendingOrOther = rows.filter(row => startStatus(row) !== "started" || isPendingResult(row));
  const groups = [
    { key: "starts", label: L("Recorded starts", "استارت‌های ثبت‌شده"), rows: finalized },
    { key: "entries", label: L("Pending results or non-runners", "در انتظار نتیجه یا بدون استارت تأییدشده"), rows: pendingOrOther },
  ];
  return <>{groups.map(group => group.rows.length > 0 && <section key={group.key} data-race-group={group.key} className="race-group">
    <h3>{group.label} <small>{entryNumber(group.rows.length)}</small></h3>
    <ul className="race-items">
      {group.rows.map(row => {
        const status = startStatus(row), pending = isPendingResult(row), rank = finishPosition(row);
        const clock = formatFinishTime(row, locale);
        // For the 1st-place winner, dL is 0 because there is no leader ahead.
        const gap = status === "started" && !pending && rank !== 1 ? decimal(row.dl, false) : null;
        const number = raceInteger(row.number), rating = raceInteger(row.entrance_rating);
        const horseId = row.registry_horse_id;
        const title = row.horse_name || (horseId ? `#${horseId}` : L("Horse name unavailable", "نام اسب ثبت نشده"));
        const fields: Array<[string, ReactNode]> = [
          [L("Saddlecloth No.", "شماره پیراهن"), number === null ? null : entryNumber(number)],
          [L("Entry rating (IOR)", "ریتینگ ورودی (IOR)"), rating === null ? null : entryNumber(rating)],
          [L("Assigned weight", "وزن تعیین‌شده"), kilos(row.weight)],
          [L("Carried weight", "وزن حمل‌شده"), status === "started" && !pending ? kilos(row.carried_weight) : null],
          [L("Tack / tools weight", "وزن لوازم"), status === "started" && !pending ? kilos(row.tools_weight) : null],
          [L("Jockey", "چابک‌سوار"), row.rider_name?.trim()],
          [L("Trainer", "مربی"), row.coach_name?.trim()],
          [status === "started" && !pending ? L("Owner at the race", "مالک در زمان کورس") : L("Owner on the racecard", "مالک درج‌شده در جدول کورس"), row.owner_text?.trim()],
        ];
        if (status === "started" && !pending) fields.unshift(
          [L("Recorded time", "زمان ثبت‌شده"), clock ? <span className="race-clock" dir="ltr">{clock}</span> : null],
          [L("Gap behind winner (dL)", "فاصله تا نفر اول (dL)"), rank === 1 ? L("Winner", "پیشتاز / برنده") : gap !== null ? `${gap} ${L("lengths", "طول اسب")}` : null],
        );
        return <li key={row.racehorse_id} className="race-item">
          <div className="race-item-head">
            <div className="race-heading">
              {horseHref ? (horseId && /^[1-9]\d*$/.test(horseId) ? <a dir="auto" href={horseHref(horseId)}>{title}</a> : <b dir="auto">{title}</b>) : <>
                <RaceHeading race={row} locale={locale} calendar={calendar} />
                {raceHref && /^[A-Za-z0-9_-]{4,64}$/.test(row.race_id) && <a className="race-card-link" href={raceHref(row.race_id)}>{L("Race card", "جدول کورس")} ↗</a>}
              </>}
            </div>
            <span className="race-place" data-status={pending ? "pending" : status} data-podium={rank !== null && rank <= 3 ? rank : undefined}>
              {rank !== null ? `${L("Place", "مقام")} ${entryNumber(rank)}`
                : pending ? L("Pending result", "در انتظار انتشار نتیجه")
                  : status === "started" ? L("No placing recorded", "مقام ثبت نشده")
                    : status === "non_runner" ? L("Did not start", "استارت نزده")
                      : L("Result not confirmed", "نتیجه تأیید نشده")}
            </span>
          </div>
          <dl className="race-fields">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><bdi>{value || "—"}</bdi></dd></div>)}</dl>
        </li>;
      })}
    </ul>
  </section>)}</>;
}

export function RacingProvenanceNote({ locale }: { locale: RacingLocale }) {
  const L = copy(locale);
  return <p className="race-note">{L("Source: Asbdavani archive. Imported records are not independently verified and may not include the latest cards or results. Some historical links in the racing summary used name and birth-year matching; owner names reflect the specific racecard, not proof of current ownership.", "منبع: آرشیو اسب‌دوانی (Asbdavani). سوابق واردشده مستقلاً تأیید نشده‌اند و ممکن است آخرین جدول‌ها یا نتایج را نداشته باشند. برخی پیوندهای تاریخی در آمار کورس بر اساس تطبیق نام و سال تولد انجام شده‌اند؛ نام مالک نیز مربوط به همان جدول کورس است و مالکیت فعلی را ثابت نمی‌کند.")}</p>;
}

export function HorseRacingRecord({ read, locale, calendar, raceHref }: {
  read: HorseSection<HorseRacingResponse>; locale: RacingLocale; calendar?: RacingCalendar; raceHref?: (id: string) => string;
}) {
  const L = copy(locale);
  const { data } = read;
  const shownStarts = data ? (data.summary.finalized_starts ?? data.summary.starts) : 0;
  const pendingCount = data?.summary.pending_entries ?? 0;
  const totals: Array<[number, string]> = data ? [
    [shownStarts, L("Confirmed starts", "استارت‌های دارای نتیجه")],
    ...(pendingCount > 0 ? [[pendingCount, L("Pending / unresulted", "در انتظار نتیجه")] as [number, string]] : []),
    [data.summary.wins, L("Wins", "مقام اول")],
    [data.summary.second_places, L("Second", "مقام دوم")],
    [data.summary.third_places, L("Third", "مقام سوم")],
  ] : [];
  return <section className="race-record" data-surface="horse-racing" aria-label={L("Racing record", "کارنامهٔ کورس")}>
    <header className="race-record-head"><h2>{L("Racing record", "کارنامهٔ کورس")}</h2></header>
    {read.phase === "loading" || read.phase === "idle" ? <p role="status">{L("Loading racing record…", "در حال بارگذاری کارنامهٔ کورس…")}</p>
      : read.phase === "error" || !data ? <div role="alert"><p>{L("Could not load the racing record.", "کارنامهٔ کورس بارگذاری نشد.")}</p><button type="button" className="race-retry" onClick={read.retry}>{L("Try again", "تلاش دوباره")}</button></div>
      : <>
        <RacingProvenanceNote locale={locale} />
        {data.results.length ? <>
          <dl className="race-stats">{totals.map(([value, term]) => <div key={term}><dt>{term}</dt><dd>{raceDigits(value, locale)}</dd></div>)}</dl>
          {data.summary.entries != null && data.summary.entries > data.results.length && <p className="race-note">{L("Showing the most recent archive entries.", "جدیدترین ورودی‌های آرشیو نمایش داده می‌شوند.")}</p>}
          <RacingEntries rows={data.results} raceHref={raceHref} locale={locale} calendar={calendar} />
          <p className="race-note">{L("Date = archived meeting date. Recorded time uses minutes:seconds.milliseconds. dL is the finish-line gap behind the winner in horse lengths. IOR is the entry rating, not a placing; the saddlecloth number is not the starting gate.", "تاریخ، تاریخ جلسه در آرشیو است. زمان ثبت‌شده به‌صورت دقیقه:ثانیه.هزارم ثانیه است. dL فاصله تا نفر اول بر حسب طول اسب است. IOR ریتینگ ورودی است، نه مقام؛ شماره پیراهن هم شماره دپار (استارت‌باکس) نیست.")}</p>
        </> : <p className="race-note">{L("No racing entries are linked in this archive.", "ورودی کورسی در این آرشیو به پرونده پیوند نخورده است.")}</p>}
      </>}
  </section>;
}
