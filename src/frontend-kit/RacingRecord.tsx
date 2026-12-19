import type { ReactNode } from "react";
import type { HorseRacingResponse, RacingResultRecord } from "../contracts/platform";
import type { HorseSection } from "./useHorseSection";
import { formatPrizeToman, parseRacePrizes } from "./racingLabels";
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
  runnerCareerSummary,
  runnerPedigreeSummary,
  runnerProfileMeta,
  safeExternalMediaUrl,
  startStatus,
  type RaceContext,
  type RacingCalendar,
  type RacingLocale,
} from "./racingPresentation";
import "./racing-record.css";

type CopyTuple = readonly [en: string, fa: string, ar: string, fr: string];
const copy = (locale: RacingLocale) => (en: string, fa: string, ar?: string, fr?: string) => {
  if (locale === "fa") return fa;
  if (locale === "ar") return ar ?? en;
  if (locale === "fr") return fr ?? en;
  return en;
};
const pickQuad = (q: CopyTuple, locale: RacingLocale) => copy(locale)(q[0], q[1], q[2], q[3]);

export function RaceHeading({ race, locale, calendar, showPrizes = false }: { race: RaceContext; locale: RacingLocale; calendar?: RacingCalendar; showPrizes?: boolean }) {
  const L = copy(locale);
  const context = raceContext(race, locale, calendar);
  const badges = raceBadges(race, locale);
  const prizeSummary = showPrizes ? racePrizeSummary(race.prizes, locale) : null;
  return <>
    <b dir="auto">{context.meeting || L("Race meeting", "جلسه کورس", "حفل السباق", "Réunion de courses")}</b>
    <span className="race-meta">
      {context.date && <time dateTime={context.date.iso}>{context.date.text}</time>}
      {context.distance && <span>{context.distance}</span>}
    </span>
    {badges.length > 0 && <span className="race-badges">{badges.map(b => <span key={b.key} className="race-badge" data-tone={b.tone ?? "neutral"}>{b.label}</span>)}</span>}
    {context.className && <span className="race-class"><span>{L("Class / conditions", "کلاس / شرایط", "الفئة / الشروط", "Classe / conditions")}: </span><bdi>{context.className}</bdi></span>}
    {prizeSummary && <span className="race-prize">{prizeSummary}</span>}
  </>;
}

export function RacePrizeTable({ prizesJson, locale }: { prizesJson: string | null | undefined; locale: RacingLocale }) {
  const entries = parseRacePrizes(prizesJson);
  if (!entries.length) return null;
  const L = copy(locale);
  return <section className="race-prizes" aria-label={L("Prize breakdown", "جدول جوایز", "توزيع الجوائز", "Répartition des allocations")}>
    <h3>{L("Prize breakdown", "جدول جوایز", "توزيع الجوائز", "Répartition des allocations")}</h3>
    <ol className="race-prize-list">
      {entries.map(entry => <li key={entry.rank}><span>{L(`Place ${entry.rank}`, `مقام ${raceDigits(entry.rank, locale)}`, `المركز ${entry.rank}`, `${entry.rank}e place`)}</span><b>{formatPrizeToman(entry.amount, locale)}</b></li>)}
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
    return n === null ? null : `${n} ${L("kg", "کیلوگرم", "كجم", "kg")}`;
  };
  const hasAnyDraw = rows.some(r => raceInteger(r.draw_gate) !== null);
  const hasAnyEarnings = rows.some(r => (raceNumber(r.prize_earned) ?? 0) > 0);
  const finalized = rows.filter(row => startStatus(row) === "started" && !isPendingResult(row));
  const pendingOrOther = rows.filter(row => startStatus(row) !== "started" || isPendingResult(row));
  const groups = [
    { key: "starts", label: L("Recorded starts", "استارت‌های ثبت‌شده", "الانطلاقات المسجّلة", "Départs enregistrés"), rows: finalized, isFinal: true },
    { key: "entries", label: L("Pending results or non-runners", "در انتظار نتیجه یا بدون استارت تأییدشده", "نتائج قيد الانتظار أو غير مشاركين", "Résultats en attente ou non-partants"), rows: pendingOrOther, isFinal: false },
  ];

  const renderPlace = (status: string, pending: boolean, rank: number | null) => (
    <span className="race-place" data-status={pending ? "pending" : status} data-podium={rank !== null && rank <= 3 ? rank : undefined}>
      {rank !== null ? `${L("Place", "مقام", "المركز", "Place")} ${entryNumber(rank)}`
        : pending ? L("Pending result", "در انتظار انتشار نتیجه", "نتيجة قيد الانتظار", "Résultat en attente")
          : status === "started" ? L("No placing recorded", "مقام ثبت نشده", "لا يوجد مركز مسجّل", "Aucun classement enregistré")
            : status === "non_runner" ? L("Did not start", "استارت نزده", "لم ينطلق", "Non-partant")
              : L("Result not confirmed", "نتیجه تأیید نشده", "نتيجة غير مؤكدة", "Résultat non confirmé")}
    </span>
  );

  const buildRow = (row: RacingResultRecord) => {
    const status = startStatus(row), pending = isPendingResult(row), rank = finishPosition(row);
    const clock = formatFinishTime(row, locale);
    // For the 1st-place winner, dL is 0 because there is no leader ahead.
    const gap = status === "started" && !pending && rank !== 1 ? decimal(row.dl, false) : null;
    const number = raceInteger(row.number), rating = raceInteger(row.entrance_rating), draw = raceInteger(row.draw_gate);
    const earningNum = raceNumber(row.prize_earned);
    const earning = earningNum !== null && earningNum > 0 ? formatPrizeToman(earningNum, locale) : null;
    const media = safeExternalMediaUrl(row.media_url);
    const horseId = row.registry_horse_id;
    const title = row.horse_name || (horseId ? `#${horseId}` : L("Horse name unavailable", "نام اسب ثبت نشده", "اسم الحصان غير متاح", "Nom du cheval indisponible"));
    const pedigree = horseHref ? runnerPedigreeSummary(row) : null;
    const profileMeta = horseHref ? runnerProfileMeta(row, locale, calendar) : null;
    const career = horseHref ? runnerCareerSummary(row, locale) : null;
    const gapText = rank === 1 ? L("Winner", "پیشتاز / برنده", "الفائز", "Vainqueur") : gap !== null ? `${gap} ${L("lengths", "طول اسب", "أطوال", "longueurs")}` : null;
    const weightSummary = [
      kilos(row.weight),
      status === "started" && !pending ? kilos(row.carried_weight) : null,
    ].filter(Boolean).join(" / ") || null;
    const fields: Array<[string, ReactNode]> = [
      [L("Saddlecloth No.", "شماره پیراهن", "رقم السرج", "N° de tapis"), number === null ? null : entryNumber(number)],
      ...(hasAnyDraw ? [[L("Draw gate", "شماره دپار", "بوابة الانطلاق", "Corde"), draw === null ? null : entryNumber(draw)] as [string, ReactNode]] : []),
      [L("Entry rating (IOR)", "ریتینگ ورودی (IOR)", "تصنيف المشاركة (IOR)", "Valeur d’engagement (IOR)"), rating === null ? null : entryNumber(rating)],
      [L("Assigned weight", "وزن تعیین‌شده", "الوزن المقرّر", "Poids attribué"), kilos(row.weight)],
      [L("Carried weight", "وزن حمل‌شده", "الوزن المحمول", "Poids porté"), status === "started" && !pending ? kilos(row.carried_weight) : null],
      [L("Tack / tools weight", "وزن لوازم", "وزن العتاد والسرج", "Poids du harnachement"), status === "started" && !pending ? kilos(row.tools_weight) : null],
      [L("Jockey", "چابک‌سوار", "الخيّال", "Jockey"), row.rider_name?.trim()],
      [L("Trainer", "مربی", "المدرّب", "Entraîneur"), row.coach_name?.trim()],
      [status === "started" && !pending ? L("Owner at the race", "مالک در زمان کورس", "المالك في السباق", "Propriétaire à la course") : L("Owner on the racecard", "مالک درج‌شده در جدول کورس", "المالك في بطاقة السباق", "Propriétaire sur le programme"), row.owner_text?.trim()],
      ...(earning ? [[L("Prize earned", "جایزه کسب‌شده", "الجائزة المكتسبة", "Gains"), earning] as [string, ReactNode]] : []),
      ...(media ? [[L("Replay", "ویدیوی کورس", "إعادة السباق", "Rediffusion"), <a key="media" className="race-card-link" href={media} target="_blank" rel="noopener noreferrer">{L("Watch replay", "مشاهده ویدیو", "مشاهدة الإعادة", "Voir la course")} ↗</a>] as [string, ReactNode]] : []),
    ];
    if (status === "started" && !pending) fields.unshift(
      [L("Recorded time", "زمان ثبت‌شده", "الزمن المسجّل", "Temps enregistré"), clock ? <span className="race-clock" dir="ltr">{clock}</span> : null],
      [L("Gap behind winner (dL)", "فاصله تا نفر اول (dL)", "الفارق خلف الفائز (dL)", "Écart au vainqueur (dL)"), gapText],
    );
    if (pedigree) fields.push([L("Pedigree", "شجره", "النسب", "Origines"), pedigree]);
    if (career) fields.push([L("Form (S: W-2-3)", "کارنامه (استارت: ۱-۲-۳)", "السجل (انطلاق: ١-٢-٣)", "Palmarès (D: 1-2-3)"), career]);
    return { row, status, pending, rank, clock, gapText, number, rating, draw, earning, media, horseId, title, pedigree, profileMeta, career, weightSummary, fields };
  };

  return <>{groups.map(group => {
    if (!group.rows.length) return null;
    const items = group.rows.map(buildRow);
    return <section key={group.key} data-race-group={group.key} className="race-group">
      <h3>{group.label} <small>{entryNumber(group.rows.length)}</small></h3>

      {/* Desktop aligned racecard table (Racing Post / asbdavani standard) */}
      <div className="race-table-wrap">
        <table className="race-table">
          <thead>
            <tr>
              <th>{L("Place", "مقام", "المركز", "Place")}</th>
              {horseHref ? (
                <>
                  <th>{L("No.", "شماره", "الرقم", "N°")}</th>
                  {hasAnyDraw && <th>{L("Gate", "دپار", "البوابة", "Corde")}</th>}
                  <th>{L("Horse / Pedigree", "اسب / شجره", "الحصان / النسب", "Cheval / Origines")}</th>
                </>
              ) : (
                <th>{L("Meeting / Class", "جلسه / کلاس", "الحفل / الفئة", "Réunion / Classe")}</th>
              )}
              <th>{L("IOR", "IOR", "IOR", "IOR")}</th>
              <th>{L("Weight (A/C)", "وزن (تعیین/حمل)", "الوزن", "Poids")}</th>
              {group.isFinal && <>
                <th>{L("Time", "زمان", "الزمن", "Temps")}</th>
                <th>{L("dL", "فاصله (dL)", "الفارق", "Écart")}</th>
              </>}
              <th>{L("Jockey / Trainer", "چابک‌سوار / مربی", "الخيّال / المدرّب", "Jockey / Entraîneur")}</th>
              <th>{L("Owner", "مالک", "المالك", "Propriétaire")}</th>
              {hasAnyEarnings && <th>{L("Prize", "جایزه", "الجائزة", "Gains")}</th>}
            </tr>
          </thead>
          <tbody>
            {items.map(item => {
              const { row, status, pending, rank, clock, gapText, number, rating, draw, earning, media, horseId, title, pedigree, profileMeta, career } = item;
              return <tr key={row.racehorse_id}>
                <td className="race-td-place">{renderPlace(status, pending, rank)}</td>
                {horseHref ? (
                  <>
                    <td className="race-td-num">{number === null ? "—" : entryNumber(number)}</td>
                    {hasAnyDraw && <td className="race-td-num">{draw === null ? "—" : entryNumber(draw)}</td>}
                    <td className="race-td-main">
                      <div className="race-runner-title">
                        {horseId && /^[1-9]\d*$/.test(horseId) ? <a dir="auto" href={horseHref(horseId)}>{title}</a> : <b dir="auto">{title}</b>}
                        {media && <a className="race-card-link race-replay-inline" href={media} target="_blank" rel="noopener noreferrer">▶ {L("Replay", "ویدیو", "إعادة", "Vidéo")}</a>}
                      </div>
                      {(profileMeta || career) && <div className="race-submeta">{[profileMeta, career && `${L("Record", "کارنامه", "السجل", "Palmarès")} ${career}`].filter(Boolean).join(" · ")}</div>}
                      {pedigree && <div className="race-submeta" dir="auto">{pedigree}</div>}
                    </td>
                  </>
                ) : (
                  <td className="race-td-main">
                    <div className="race-heading">
                      <RaceHeading race={row} locale={locale} calendar={calendar} />
                      <span className="race-inline-links">
                        {raceHref && /^[A-Za-z0-9_-]{4,64}$/.test(row.race_id) && <a className="race-card-link" href={raceHref(row.race_id)}>{L("Race card", "جدول کورس", "بطاقة السباق", "Programme")} ↗</a>}
                        {media && <a className="race-card-link" href={media} target="_blank" rel="noopener noreferrer">▶ {L("Replay", "ویدیو", "إعادة", "Vidéo")}</a>}
                      </span>
                    </div>
                  </td>
                )}
                <td className="race-td-num">{rating === null ? "—" : entryNumber(rating)}</td>
                <td className="race-td-num">
                  <div>{item.weightSummary || "—"}</div>
                  {status === "started" && !pending && kilos(row.tools_weight) && <div className="race-submeta">{L("Tack", "لوازم", "العتاد", "Harn.")}: {kilos(row.tools_weight)}</div>}
                </td>
                {group.isFinal && <>
                  <td className="race-td-num">{clock ? <span className="race-clock" dir="ltr">{clock}</span> : "—"}</td>
                  <td className="race-td-num">{gapText || "—"}</td>
                </>}
                <td>
                  <div dir="auto">{row.rider_name?.trim() || "—"}</div>
                  {row.coach_name?.trim() && <div className="race-submeta" dir="auto">{row.coach_name.trim()}</div>}
                </td>
                <td><span dir="auto">{row.owner_text?.trim() || "—"}</span></td>
                {hasAnyEarnings && <td className="race-td-num">{earning || "—"}</td>}
              </tr>;
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile / narrow-container card layout */}
      <ul className="race-items">
        {items.map(item => {
          const { row, status, pending, rank, horseId, title, profileMeta, fields } = item;
          return <li key={row.racehorse_id} className="race-item">
            <div className="race-item-head">
              <div className="race-heading">
                {horseHref ? <>
                  {horseId && /^[1-9]\d*$/.test(horseId) ? <a dir="auto" href={horseHref(horseId)}>{title}</a> : <b dir="auto">{title}</b>}
                  {profileMeta && <span className="race-submeta">{profileMeta}</span>}
                </> : <>
                  <RaceHeading race={row} locale={locale} calendar={calendar} />
                  {raceHref && /^[A-Za-z0-9_-]{4,64}$/.test(row.race_id) && <a className="race-card-link" href={raceHref(row.race_id)}>{L("Race card", "جدول کورس", "بطاقة السباق", "Programme")} ↗</a>}
                </>}
              </div>
              {renderPlace(status, pending, rank)}
            </div>
            <dl className="race-fields">{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd><bdi>{value || "—"}</bdi></dd></div>)}</dl>
          </li>;
        })}
      </ul>
    </section>;
  })}</>;
}

export function RacingProvenanceNote({ locale }: { locale: RacingLocale }) {
  const q: CopyTuple = [
    "Source: Asbdavani archive. Imported records are not independently verified and may not include the latest cards or results. Some historical links in the racing summary used name and birth-year matching; owner names reflect the specific racecard, not proof of current ownership.",
    "منبع: آرشیو اسب‌دوانی (Asbdavani). سوابق واردشده مستقلاً تأیید نشده‌اند و ممکن است آخرین جدول‌ها یا نتایج را نداشته باشند. برخی پیوندهای تاریخی در آمار کورس بر اساس تطبیق نام و سال تولد انجام شده‌اند؛ نام مالک نیز مربوط به همان جدول کورس است و مالکیت فعلی را ثابت نمی‌کند.",
    "المصدر: أرشيف أسب‌دواني (Asbdavani). السجلات المستوردة غير موثّقة بشكل مستقل وقد لا تتضمن أحدث البطاقات أو النتائج. بعض الروابط التاريخية في ملخص السباقات استندت إلى مطابقة الاسم وسنة الميلاد؛ وأسماء الملّاك تخص بطاقة السباق المحددة ولا تثبت الملكية الحالية.",
    "Source : archive Asbdavani. Les données importées ne sont pas vérifiées de manière indépendante et peuvent ne pas inclure les derniers programmes ou résultats. Certains liens historiques reposent sur le nom et l’année de naissance ; les propriétaires affichés correspondent au programme de la course et ne prouvent pas la propriété actuelle.",
  ];
  return <p className="race-note">{pickQuad(q, locale)}</p>;
}

export function HorseRacingRecord({ read, locale, calendar, raceHref }: {
  read: HorseSection<HorseRacingResponse>; locale: RacingLocale; calendar?: RacingCalendar; raceHref?: (id: string) => string;
}) {
  const L = copy(locale);
  const { data } = read;
  const shownStarts = data ? (data.summary.finalized_starts ?? data.summary.starts) : 0;
  const pendingCount = data?.summary.pending_entries ?? 0;
  const totals: Array<[number, string]> = data ? [
    [shownStarts, L("Confirmed starts", "استارت‌های دارای نتیجه", "الانطلاقات المؤكدة", "Départs confirmés")],
    ...(pendingCount > 0 ? [[pendingCount, L("Pending / unresulted", "در انتظار نتیجه", "قيد الانتظار", "En attente")] as [number, string]] : []),
    [data.summary.wins, L("Wins", "مقام اول", "الانتصارات", "Victoires")],
    [data.summary.second_places, L("Second", "مقام دوم", "المركز الثاني", "2e place")],
    [data.summary.third_places, L("Third", "مقام سوم", "المركز الثالث", "3e place")],
  ] : [];
  return <section className="race-record" data-surface="horse-racing" aria-label={L("Racing record", "کارنامهٔ کورس", "سجل السباقات", "Palmarès de courses")}>
    <header className="race-record-head"><h2>{L("Racing record", "کارنامهٔ کورس", "سجل السباقات", "Palmarès de courses")}</h2></header>
    {read.phase === "loading" || read.phase === "idle" ? <p role="status">{L("Loading racing record…", "در حال بارگذاری کارنامهٔ کورس…", "جارٍ تحميل سجل السباقات…", "Chargement du palmarès…")}</p>
      : read.phase === "error" || !data ? <div role="alert"><p>{L("Could not load the racing record.", "کارنامهٔ کورس بارگذاری نشد.", "تعذّر تحميل سجل السباقات.", "Impossible de charger le palmarès.")}</p><button type="button" className="race-retry" onClick={read.retry}>{L("Try again", "تلاش دوباره", "إعادة المحاولة", "Réessayer")}</button></div>
      : <>
        <RacingProvenanceNote locale={locale} />
        {data.results.length ? <>
          <dl className="race-stats">{totals.map(([value, term]) => <div key={term}><dt>{term}</dt><dd>{raceDigits(value, locale)}</dd></div>)}</dl>
          {data.summary.entries != null && data.summary.entries > data.results.length && <p className="race-note">{L("Showing the most recent archive entries.", "جدیدترین ورودی‌های آرشیو نمایش داده می‌شوند.", "تُعرض أحدث سجلات الأرشيف.", "Affichage des entrées les plus récentes.")}</p>}
          <RacingEntries rows={data.results} raceHref={raceHref} locale={locale} calendar={calendar} />
          <p className="race-note">{L("Date = archived meeting date. Recorded time uses minutes:seconds.milliseconds. dL is the finish-line gap behind the winner in horse lengths. IOR is the entry rating, not a placing; the saddlecloth number is not the starting gate.", "تاریخ، تاریخ جلسه در آرشیو است. زمان ثبت‌شده به‌صورت دقیقه:ثانیه.هزارم ثانیه است. dL فاصله تا نفر اول بر حسب طول اسب است. IOR ریتینگ ورودی است، نه مقام؛ شماره پیراهن هم شماره دپار (استارت‌باکس) نیست.", "التاريخ هو تاريخ حفل السباق في الأرشيف. الزمن المسجّل بصيغة دقيقة:ثانية.ملّي ثانية. dL هو الفارق خلف الفائز بأطوال الخيل. IOR تصنيف المشاركة وليس مركزًا؛ ورقم السرج ليس بوابة الانطلاق.", "La date correspond à la réunion archivée. Le temps est au format minutes:secondes.millisecondes. dL indique l’écart au vainqueur en longueurs. IOR est une valeur d’engagement, pas un classement ; le numéro de tapis n’est pas le numéro de corde.")}</p>
        </> : <p className="race-note">{L("No racing entries are linked in this archive.", "ورودی کورسی در این آرشیو به پرونده پیوند نخورده است.", "لا توجد مشاركات سباق مرتبطة بهذا السجل في الأرشيف.", "Aucune participation n’est liée à cette fiche dans l’archive.")}</p>}
      </>}
  </section>;
}
