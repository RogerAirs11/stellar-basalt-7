import type { ReactNode } from "react";
import type { HorseCoOwnerRecord, HorseRacingResponse, RaceMediaAsset, RacingDopingCase, RacingRaceRecord, RacingResultRecord } from "../contracts/platform";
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

function formatRialAmount(value: number | null | undefined, locale: RacingLocale): string | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;
  const formatted = new Intl.NumberFormat(locale === "fa" ? "fa-IR" : locale === "ar" ? "ar-EG" : locale === "fr" ? "fr-FR" : "en-US").format(Math.trunc(value));
  const unit = locale === "fa" ? "ریال" : locale === "ar" ? "ريال" : "IRR";
  return `${formatted} ${unit}`;
}

function matchRunnerDoping(row: RacingResultRecord, dopingByHorse: Map<string, RacingDopingCase>): {
  flagged: boolean;
  drugs: string | null;
  suspensionWeeks: number | null;
} {
  const fromRow = Boolean(row.doping_status || row.doping_drugs_fa || row.doping_drugs_en);
  const fromList = (row.registry_horse_id ? dopingByHorse.get(`id:${row.registry_horse_id}`) : undefined)
    ?? (row.horse_name ? dopingByHorse.get(`name:${row.horse_name.trim()}`) : undefined);
  const drugsFa = row.doping_drugs_fa ?? fromList?.drugs_fa ?? null;
  const drugsEn = row.doping_drugs_en ?? fromList?.drugs_en ?? null;
  const drugs = [drugsFa, drugsEn].find(v => typeof v === "string" && v.trim().length > 0)?.trim() ?? null;
  const susp = row.doping_suspension_weeks ?? fromList?.suspension_weeks ?? null;
  return { flagged: fromRow || Boolean(fromList), drugs, suspensionWeeks: typeof susp === "number" && susp > 0 ? susp : null };
}

export function RaceMediaBar({ race, assets, locale }: {
  race: RacingRaceRecord;
  assets?: RaceMediaAsset[];
  locale: RacingLocale;
}) {
  const L = copy(locale);
  const links: Array<{ key: string; href: string; label: string }> = [];
  const seen = new Set<string>();
  const push = (key: string, raw: string | null | undefined, label: string) => {
    const safe = safeExternalMediaUrl(raw);
    if (!safe || seen.has(safe)) return;
    seen.add(safe);
    links.push({ key, href: safe, label });
  };
  push("primary", race.primary_video_url, `▶ ${L("Race video (Aparat)", "ویدیوی کورس (آپارات)", "فيديو السباق", "Vidéo de la course")}`);
  push("photo", race.photo_finish_url, L("Photo finish", "فتوفینیش", "صورة خط النهاية", "Photo-finish"));
  for (const [idx, asset] of (assets ?? []).entries()) {
    const isPhoto = /photo/i.test(asset.asset_type);
    const baseLabel = asset.title?.trim() || asset.camera_name?.trim()
      || (isPhoto ? L("Photo finish", "فتوفینیش", "صورة خط النهاية", "Photo-finish") : L("Replay video", "ویدیوی بازپخش", "فيديو الإعادة", "Vidéo"));
    push(`asset-${idx}`, asset.url, isPhoto ? baseLabel : `▶ ${baseLabel}`);
  }
  if (!links.length) return null;
  return <div className="race-media-bar" role="region" aria-label={L("Race media", "رسانه‌های کورس", "وسائط السباق", "Médias de la course")}>
    {links.map(link => <a key={link.key} className="race-media-link" href={link.href} target="_blank" rel="noopener noreferrer">{link.label} ↗</a>)}
  </div>;
}

export function RaceDopingPanel({ cases, locale, showHorse = false }: {
  cases?: RacingDopingCase[];
  locale: RacingLocale;
  showHorse?: boolean;
}) {
  if (!cases?.length) return null;
  const L = copy(locale);
  return <section className="race-doping-panel" aria-label={L("Doping sanctions", "احکام دوپینگ", "عقوبات المنشطات", "Sanctions antidopage")}>
    <h3>{L("Doping sanctions", "احکام دوپینگ ثبت‌شده", "عقوبات المنشطات المسجّلة", "Sanctions antidopage enregistrées")} ({raceDigits(cases.length, locale)})</h3>
    <ul className="race-doping-list">
      {cases.map(item => {
        const drugLabel = locale === "fa"
          ? (item.drugs_fa || item.drugs_en || "—")
          : (item.drugs_en || item.drugs_fa || "—");
        const fine = formatRialAmount(item.fine_rial, locale);
        const verifiedUrl = item.url_verified === 1 ? safeExternalMediaUrl(item.source_url) : null;
        return <li key={item.case_id}>
          <div>
            <span className="race-doping-flag">{L("Doping", "دوپینگ", "منشطات", "Dopage")}</span>{" "}
            {showHorse && item.horse_name_fa && <b dir="auto">{item.horse_name_fa} · </b>}
            <span dir="auto">{drugLabel}</span>
            <div className="race-submeta">
              {[
                item.race_date_iso || null,
                item.location_raw || item.location_city_code || null,
                item.suspension_weeks ? `${raceDigits(item.suspension_weeks, locale)} ${L("wk suspension", "هفته محرومیت", "أسبوع إيقاف", "sem. suspension")}` : null,
                fine,
              ].filter(Boolean).join(" · ")}
            </div>
          </div>
          {verifiedUrl && <a className="race-card-link" href={verifiedUrl} target="_blank" rel="noopener noreferrer">{L("Official source", "منبع رسمی", "المصدر الرسمي", "Source officielle")} ↗</a>}
        </li>;
      })}
    </ul>
  </section>;
}

export function HorseCoOwnersPanel({ coOwners, locale }: {
  coOwners?: HorseCoOwnerRecord[];
  locale: RacingLocale;
}) {
  if (!coOwners?.length) return null;
  const L = copy(locale);
  return <section className="race-coowners-panel" aria-label={L("Recorded co-owners", "مالکان مشترک ثبت‌شده", "الملّاك المشتركون", "Copropriétaires enregistrés")}>
    <h3>{L("Recorded co-owners", "مالکان مشترک ثبت‌شده", "الملّاك المشتركون المسجّلون", "Copropriétaires enregistrés")} ({raceDigits(coOwners.length, locale)})</h3>
    <ul className="race-coowners-list">
      {coOwners.map(owner => {
        const displayName = locale === "fa"
          ? (owner.owner_name_native || owner.owner_name_latin || "—")
          : (owner.owner_name_latin || owner.owner_name_native || "—");
        const secondary = locale === "fa" ? owner.owner_name_latin : owner.owner_name_native;
        const shareText = owner.share_percent !== null && owner.share_percent !== undefined
          ? `${raceDigits(owner.share_percent, locale)}%`
          : L("Share unreported", "درصد سهم نامشخص", "نسبة الملكية غير معلنة", "Part non publiée");
        return <li key={`${owner.owner_order}-${displayName}`} className="race-coowner-row">
          <div className="race-coowner-name">
            <span className="race-coowner-idx">{raceDigits(owner.owner_order, locale)}</span>
            <span dir="auto">{displayName}</span>
            {secondary && secondary !== displayName && <span className="race-submeta" dir="auto">({secondary})</span>}
          </div>
          <span className="race-share-pill" data-known={owner.share_percent != null ? "true" : "false"}>{shareText}</span>
        </li>;
      })}
    </ul>
  </section>;
}

export function RacingEntries({ rows, locale, calendar, raceHref, horseHref, dopingCases }: {
  rows: RacingResultRecord[];
  locale: RacingLocale;
  calendar?: RacingCalendar;
  /** Provide horseHref on a race card; otherwise show meeting details per row. */
  raceHref?: (id: string) => string;
  horseHref?: (id: string) => string;
  dopingCases?: RacingDopingCase[];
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
  const dopingByHorse = new Map<string, RacingDopingCase>();
  for (const c of dopingCases ?? []) {
    if (c.registry_horse_id) dopingByHorse.set(`id:${c.registry_horse_id}`, c);
    if (c.horse_name_fa) dopingByHorse.set(`name:${c.horse_name_fa.trim()}`, c);
  }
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
    const media = safeExternalMediaUrl(row.video_url || row.media_url);
    const photoFinish = safeExternalMediaUrl(row.photo_finish_url);
    const doping = matchRunnerDoping(row, dopingByHorse);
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
      ...(media ? [[L("Replay", "ویدیوی کورس", "إعادة السباق", "Rediffusion"), <a key="media" className="race-card-link" href={media} target="_blank" rel="noopener noreferrer">▶ {L("Watch video", "مشاهده ویدیو", "مشاهدة الفيديو", "Voir la vidéo")} ↗</a>] as [string, ReactNode]] : []),
      ...(photoFinish ? [[L("Photo finish", "فتوفینیش", "صورة خط النهاية", "Photo-finish"), <a key="pf" className="race-card-link" href={photoFinish} target="_blank" rel="noopener noreferrer">{L("View photo finish", "مشاهده فتوفینیش", "عرض صورة النهاية", "Voir photo-finish")} ↗</a>] as [string, ReactNode]] : []),
      ...(doping.flagged ? [[L("Doping", "دوپینگ", "منشطات", "Dopage"), <span key="dop"><span className="race-doping-flag">{L("Positive", "مثبت", "إيجابي", "Positif")}</span>{doping.drugs ? ` ${doping.drugs}` : ""}{doping.suspensionWeeks ? ` (${entryNumber(doping.suspensionWeeks)} ${L("wk", "هفته", "أسبوع", "sem.")})` : ""}</span>] as [string, ReactNode]] : []),
    ];
    if (status === "started" && !pending) fields.unshift(
      [L("Recorded time", "زمان ثبت‌شده", "الزمن المسجّل", "Temps enregistré"), clock ? <span className="race-clock" dir="ltr">{clock}</span> : null],
      [L("Gap behind winner (dL)", "فاصله تا نفر اول (dL)", "الفارق خلف الفائز (dL)", "Écart au vainqueur (dL)"), gapText],
    );
    if (pedigree) fields.push([L("Pedigree", "شجره", "النسب", "Origines"), pedigree]);
    if (career) fields.push([L("Form (S: W-2-3)", "کارنامه (استارت: ۱-۲-۳)", "السجل (انطلاق: ١-٢-٣)", "Palmarès (D: 1-2-3)"), career]);
    return { row, status, pending, rank, clock, gapText, number, rating, draw, earning, media, photoFinish, doping, horseId, title, pedigree, profileMeta, career, weightSummary, fields };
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
              const { row, status, pending, rank, clock, gapText, number, rating, draw, earning, media, photoFinish, doping, horseId, title, pedigree, profileMeta, career } = item;
              return <tr key={row.racehorse_id} data-doping={doping.flagged ? "true" : undefined} data-rank={rank !== null ? (rank <= 3 ? rank : "other") : undefined} data-status={pending ? "pending" : status}>
                <td className="race-td-place">{renderPlace(status, pending, rank)}</td>
                {horseHref ? (
                  <>
                    <td className="race-td-num">{number === null ? "—" : entryNumber(number)}</td>
                    {hasAnyDraw && <td className="race-td-num">{draw === null ? "—" : entryNumber(draw)}</td>}
                    <td className="race-td-main">
                      <div className="race-runner-title">
                        {horseId && /^[1-9]\d*$/.test(horseId) ? <a dir="auto" href={horseHref(horseId)}>{title}</a> : <b dir="auto">{title}</b>}
                        {media && <a className="race-card-link race-replay-inline" href={media} target="_blank" rel="noopener noreferrer">▶ {L("Video", "ویدیو", "فيديو", "Vidéo")}</a>}
                        {photoFinish && <a className="race-card-link race-replay-inline" href={photoFinish} target="_blank" rel="noopener noreferrer">{L("Photo", "فتوفینیش", "صورة", "Photo")}</a>}
                        {doping.flagged && <span className="race-doping-flag">{L("Doping", "دوپینگ", "منشطات", "Dopage")}</span>}
                      </div>
                      {doping.flagged && (doping.drugs || doping.suspensionWeeks) && <div className="race-doping-detail" dir="auto">{[doping.drugs, doping.suspensionWeeks ? `${entryNumber(doping.suspensionWeeks)} ${L("wk", "هفته محرومیت", "أسبوع إيقاف", "sem.")}` : null].filter(Boolean).join(" · ")}</div>}
                      {(profileMeta || career) && <div className="race-submeta">{[profileMeta, career && `${L("Record", "کارنامه", "السجل", "Palmarès")} ${career}`].filter(Boolean).join(" · ")}</div>}
                      {pedigree && <div className="race-submeta" dir="auto">{pedigree}</div>}
                    </td>
                  </>
                ) : (
                  <td className="race-td-main">
                    <div className="race-heading">
                      <RaceHeading race={row} locale={locale} calendar={calendar} />
                      <span className="race-inline-links">
                        {raceHref && /^[A-Za-z0-9_-]{4,64}$/.test(row.race_id) && <a className="race-card-link race-action-pill" data-kind="card" href={raceHref(row.race_id)}>{L("Race card", "جدول کورس", "بطاقة السباق", "Programme")} ↗</a>}
                        {media && <a className="race-card-link race-action-pill" data-kind="video" href={media} target="_blank" rel="noopener noreferrer">▶ {L("Video", "ویدیو", "فيديو", "Vidéo")}</a>}
                        {photoFinish && <a className="race-card-link race-action-pill" data-kind="photo" href={photoFinish} target="_blank" rel="noopener noreferrer">{L("Photo finish", "فتوفینیش", "صورة النهاية", "Photo-finish")}</a>}
                        {doping.flagged && <span className="race-doping-flag">{L("Doping", "دوپینگ", "منشطات", "Dopage")}</span>}
                      </span>
                      {doping.flagged && (doping.drugs || doping.suspensionWeeks) && <span className="race-doping-detail" dir="auto">{[doping.drugs, doping.suspensionWeeks ? `${entryNumber(doping.suspensionWeeks)} ${L("wk", "هفته محرومیت", "أسبوع إيقاف", "sem.")}` : null].filter(Boolean).join(" · ")}</span>}
                    </div>
                  </td>
                )}
                <td className="race-td-num">{rating === null ? <span className="race-muted">—</span> : <span className="race-ior-pill">{entryNumber(rating)}</span>}</td>
                <td className="race-td-num">
                  <div>{item.weightSummary || "—"}</div>
                  {status === "started" && !pending && kilos(row.tools_weight) && <div className="race-submeta">{L("Tack", "لوازم", "العتاد", "Harn.")}: {kilos(row.tools_weight)}</div>}
                </td>
                {group.isFinal && <>
                  <td className="race-td-num">{clock ? <span className="race-clock" dir="ltr">{clock}</span> : "—"}</td>
                  <td className="race-td-num">{gapText ? <span className={rank === 1 ? "race-gap-pill leader" : "race-gap-text"}>{gapText}</span> : <span className="race-muted">—</span>}</td>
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
          const { row, status, pending, rank, doping, horseId, title, profileMeta, fields } = item;
          return <li key={row.racehorse_id} className="race-item" data-doping={doping.flagged ? "true" : undefined} data-rank={rank !== null ? (rank <= 3 ? rank : "other") : undefined} data-status={pending ? "pending" : status}>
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
  const totals: Array<[string, number, string]> = data ? [
    ["starts", shownStarts, L("Confirmed starts", "استارت‌های دارای نتیجه", "الانطلاقات المؤكدة", "Départs confirmés")],
    ...(pendingCount > 0 ? [["pending", pendingCount, L("Pending / unresulted", "در انتظار نتیجه", "قيد الانتظار", "En attente")] as [string, number, string]] : []),
    ["wins", data.summary.wins, L("Wins", "مقام اول", "الانتصارات", "Victoires")],
    ["second", data.summary.second_places, L("Second", "مقام دوم", "المركز الثاني", "2e place")],
    ["third", data.summary.third_places, L("Third", "مقام سوم", "المركز الثالث", "3e place")],
  ] : [];
  return <section className="race-record" data-surface="horse-racing" aria-label={L("Racing record", "کارنامهٔ کورس", "سجل السباقات", "Palmarès de courses")}>
    <header className="race-record-head"><h2>{L("Racing record", "کارنامهٔ کورس", "سجل السباقات", "Palmarès de courses")}</h2></header>
    {read.phase === "loading" || read.phase === "idle" ? <p role="status">{L("Loading racing record…", "در حال بارگذاری کارنامهٔ کورس…", "جارٍ تحميل سجل السباقات…", "Chargement du palmarès…")}</p>
      : read.phase === "error" || !data ? <div role="alert"><p>{L("Could not load the racing record.", "کارنامهٔ کورس بارگذاری نشد.", "تعذّر تحميل سجل السباقات.", "Impossible de charger le palmarès.")}</p><button type="button" className="race-retry" onClick={read.retry}>{L("Try again", "تلاش دوباره", "إعادة المحاولة", "Réessayer")}</button></div>
      : <>
        <RacingProvenanceNote locale={locale} />
        {data.results.length ? <>
          <dl className="race-stats">{totals.map(([kind, value, term]) => <div key={term} data-stat={kind}><dt>{term}</dt><dd>{raceDigits(value, locale)}</dd></div>)}</dl>
          {data.summary.entries != null && data.summary.entries > data.results.length && <p className="race-note">{L("Showing the most recent archive entries.", "جدیدترین ورودی‌های آرشیو نمایش داده می‌شوند.", "تُعرض أحدث سجلات الأرشيف.", "Affichage des entrées les plus récentes.")}</p>}
          <HorseCoOwnersPanel coOwners={data.co_owners} locale={locale} />
          <RaceDopingPanel cases={data.doping_cases} locale={locale} />
          <RacingEntries rows={data.results} raceHref={raceHref} locale={locale} calendar={calendar} dopingCases={data.doping_cases} />
          <p className="race-note">{L("Date = archived meeting date. Recorded time uses minutes:seconds.milliseconds. dL is the finish-line gap behind the winner in horse lengths. IOR is the entry rating, not a placing; the saddlecloth number is not the starting gate.", "تاریخ، تاریخ جلسه در آرشیو است. زمان ثبت‌شده به‌صورت دقیقه:ثانیه.هزارم ثانیه است. dL فاصله تا نفر اول بر حسب طول اسب است. IOR ریتینگ ورودی است، نه مقام؛ شماره پیراهن هم شماره دپار (استارت‌باکس) نیست.", "التاريخ هو تاريخ حفل السباق في الأرشيف. الزمن المسجّل بصيغة دقيقة:ثانية.ملّي ثانية. dL هو الفارق خلف الفائز بأطوال الخيل. IOR تصنيف المشاركة وليس مركزًا؛ ورقم السرج ليس بوابة الانطلاق.", "La date correspond à la réunion archivée. Le temps est au format minutes:secondes.millisecondes. dL indique l’écart au vainqueur en longueurs. IOR est une valeur d’engagement, pas un classement ; le numéro de tapis n’est pas le numéro de corde.")}</p>
        </> : <p className="race-note">{L("No racing entries are linked in this archive.", "ورودی کورسی در این آرشیو به پرونده پیوند نخورده است.", "لا توجد مشاركات سباق مرتبطة بهذا السجل في الأرشيف.", "Aucune participation n’est liée à cette fiche dans l’archive.")}</p>}
      </>}
  </section>;
}
