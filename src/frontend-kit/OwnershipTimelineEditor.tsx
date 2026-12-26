import React, { useCallback, useEffect, useState } from "react";
import type { HorseOwnershipPeriodRecord, HorseOwnershipSummary, OwnershipTransitionType, PersonSummary, PlatformClient, RegistryDateInput } from "../contracts/platform";
import type { UiLocale } from "../shared/uiLocale";
import type { CalendarSystem, DatePrecision } from "../registry/dates";
import { TRANSITION_LABELS, formatPeriodRange, formatShareDelta, formatSharePercent, transitionLabel } from "./ownershipTimelineLabels";

const TRANSITION_OPTIONS: OwnershipTransitionType[] = ["initial", "acquisition", "transfer", "share_change", "legacy_import", "correction"];

function DateTripleFields({ label, value, calendar, precision, locale, onValue, onCalendar, onPrecision, required }: {
  label: string; value: string; calendar: CalendarSystem; precision: DatePrecision; locale: UiLocale;
  onValue: (v: string) => void; onCalendar: (c: CalendarSystem) => void; onPrecision: (p: DatePrecision) => void; required?: boolean;
}) {
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const placeholder = precision === "year" ? (calendar === "solar_hijri" ? "1403" : "2024") : precision === "month" ? (calendar === "solar_hijri" ? "1403-04" : "2024-06") : (calendar === "solar_hijri" ? "1403-04-15" : "2024-06-15");
  return (
    <div className="own-date-triple">
      <label className="own-field-label">{label}</label>
      <div className="own-date-row">
        <select aria-label={`${label} ${L("calendar", "تقویم")}`} value={calendar} onChange={(e) => onCalendar(e.target.value as CalendarSystem)}>
          <option value="gregorian">{L("Gregorian", "میلادی")}</option>
          <option value="solar_hijri">{L("Solar Hijri", "شمسی")}</option>
        </select>
        <select aria-label={`${label} ${L("precision", "دقت")}`} value={precision} onChange={(e) => onPrecision(e.target.value as DatePrecision)}>
          <option value="day">{L("Day", "روز دقیق")}</option>
          <option value="month">{L("Month", "ماه")}</option>
          <option value="year">{L("Year", "سال")}</option>
        </select>
        <input dir="ltr" value={value} onChange={(e) => onValue(e.target.value)} placeholder={placeholder} required={required} />
      </div>
    </div>
  );
}

const buildDateInput = (value: string, precision: DatePrecision, calendar: CalendarSystem): RegistryDateInput => ({ value: value.trim(), precision, calendar });

type ActiveAction =
  | { kind: "none" }
  | { kind: "close" | "change_share" | "edit"; period: HorseOwnershipPeriodRecord }
  | { kind: "confirm_delete"; periodId: number };

export function OwnershipTimelineEditor({ horseId, platform, locale, canEdit, onChanged }: {
  horseId: number; platform: PlatformClient; locale: UiLocale; canEdit: boolean; onChanged?: () => void;
}) {
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const [periods, setPeriods] = useState<HorseOwnershipPeriodRecord[]>([]);
  const [summary, setSummary] = useState<HorseOwnershipSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [action, setAction] = useState<ActiveAction>({ kind: "none" });
  const [personQuery, setPersonQuery] = useState("");
  const [personHits, setPersonHits] = useState<PersonSummary[]>([]);
  const [selectedPerson, setSelectedPerson] = useState<PersonSummary | null>(null);
  const [searching, setSearching] = useState(false);
  const [startValue, setStartValue] = useState("");
  const [startCal, setStartCal] = useState<CalendarSystem>(locale === "fa" ? "solar_hijri" : "gregorian");
  const [startPrec, setStartPrec] = useState<DatePrecision>("day");
  const [hasEnd, setHasEnd] = useState(false);
  const [endValue, setEndValue] = useState("");
  const [endCal, setEndCal] = useState<CalendarSystem>(locale === "fa" ? "solar_hijri" : "gregorian");
  const [endPrec, setEndPrec] = useState<DatePrecision>("day");
  const [shareInput, setShareInput] = useState("");
  const [transitionType, setTransitionType] = useState<OwnershipTransitionType>("acquisition");
  const [evidenceNote, setEvidenceNote] = useState("");
  const [source, setSource] = useState("");
  const [actDate, setActDate] = useState("");
  const [actCal, setActCal] = useState<CalendarSystem>(locale === "fa" ? "solar_hijri" : "gregorian");
  const [actPrec, setActPrec] = useState<DatePrecision>("day");
  const [actEndDate, setActEndDate] = useState("");
  const [actEndCal, setActEndCal] = useState<CalendarSystem>(locale === "fa" ? "solar_hijri" : "gregorian");
  const [actEndPrec, setActEndPrec] = useState<DatePrecision>("day");
  const [actHasEnd, setActHasEnd] = useState(false);
  const [actShare, setActShare] = useState("");
  const [actTransition, setActTransition] = useState<OwnershipTransitionType>("share_change");
  const [actNote, setActNote] = useState("");
  const [actSource, setActSource] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await platform.admin.horses.listOwnershipPeriods(horseId);
      setPeriods(res.periods ?? []);
      setSummary(res.summary ?? null);
    } catch (err) {
      setNotice({ text: (err as Error).message, ok: false });
    } finally {
      setLoading(false);
    }
  }, [horseId, platform]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!adding || selectedPerson || personQuery.trim().length < 2) { setPersonHits([]); return; }
    let alive = true;
    const t = window.setTimeout(async () => {
      setSearching(true);
      try { const res = await platform.people.list({ q: personQuery.trim(), limit: 8, offset: 0 }); if (alive) setPersonHits(res.people ?? []); }
      catch { if (alive) setPersonHits([]); }
      finally { if (alive) setSearching(false); }
    }, 240);
    return () => { alive = false; window.clearTimeout(t); };
  }, [adding, personQuery, selectedPerson, platform]);

  const resetAddForm = () => {
    setSelectedPerson(null); setPersonQuery(""); setPersonHits([]); setStartValue(""); setEndValue(""); setHasEnd(false);
    setShareInput(""); setEvidenceNote(""); setSource(""); setTransitionType(periods.length === 0 ? "initial" : "acquisition");
  };

  const openAction = (kind: "close" | "change_share" | "edit", p: HorseOwnershipPeriodRecord) => {
    setNotice(null); setAdding(false);
    setActDate(kind === "edit" ? p.start_value : "");
    setActCal((kind === "edit" ? p.start_calendar : (locale === "fa" ? "solar_hijri" : "gregorian")) as CalendarSystem);
    setActPrec((kind === "edit" ? p.start_precision : "day") as DatePrecision);
    setActHasEnd(Boolean(p.end_value)); setActEndDate(p.end_value ?? "");
    setActEndCal((p.end_calendar ?? (locale === "fa" ? "solar_hijri" : "gregorian")) as CalendarSystem);
    setActEndPrec((p.end_precision ?? "day") as DatePrecision);
    setActShare(p.share_percent == null ? "" : String(p.share_percent));
    setActTransition(kind === "change_share" ? "share_change" : ((p.transition_type as OwnershipTransitionType) || (kind === "close" ? "transfer" : "correction")));
    setActNote(p.evidence_note ?? ""); setActSource(p.source ?? "");
    setAction({ kind, period: p });
  };

  const submitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPerson) { setNotice({ text: L("Select an owner from the directory first.", "ابتدا مالک را از فهرست انتخاب کنید."), ok: false }); return; }
    setBusy(true); setNotice(null);
    try {
      const share = shareInput.trim() === "" ? null : Number(shareInput.trim());
      const res = await platform.admin.horses.createOwnershipPeriod(horseId, {
        owner_person_id: selectedPerson.id,
        start: buildDateInput(startValue, startPrec, startCal),
        end: hasEnd && endValue.trim() ? buildDateInput(endValue, endPrec, endCal) : null,
        share_percent: share, transition_type: transitionType, evidence_note: evidenceNote.trim() || null, source: source.trim() || null,
      });
      await load(); onChanged?.(); resetAddForm(); setAdding(false);
      const warn = res.possible_overlap_period_ids?.length ? L(` (Possible overlap with #${res.possible_overlap_period_ids.join(", #")})`, ` (هم‌پوشانی احتمالی با #${res.possible_overlap_period_ids.join("، #")})`) : "";
      setNotice({ text: L(`Ownership period recorded.${warn}`, `دوره مالکیت ثبت شد.${warn}`), ok: true });
    } catch (err) { setNotice({ text: (err as Error).message, ok: false }); }
    finally { setBusy(false); }
  };

  const submitInlineAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (action.kind !== "close" && action.kind !== "change_share" && action.kind !== "edit") return;
    setBusy(true); setNotice(null);
    try {
      if (action.kind === "close") {
        await platform.admin.horses.updateOwnershipPeriod(horseId, action.period.id, { mode: "close", end: buildDateInput(actDate, actPrec, actCal), transition_type: actTransition, evidence_note: actNote.trim() || null, source: actSource.trim() || null });
        setNotice({ text: L("Ownership period closed.", "دوره مالکیت بسته شد."), ok: true });
      } else if (action.kind === "change_share") {
        await platform.admin.horses.updateOwnershipPeriod(horseId, action.period.id, { mode: "change_share", effective_date: buildDateInput(actDate, actPrec, actCal), new_share_percent: Number(actShare.trim()), transition_type: "share_change", evidence_note: actNote.trim() || null, source: actSource.trim() || null });
        setNotice({ text: L("Share percentage updated with full history.", "درصد سهم با ثبت تاریخچه کامل به‌روزرسانی شد."), ok: true });
      } else {
        await platform.admin.horses.updateOwnershipPeriod(horseId, action.period.id, { mode: "edit", start: buildDateInput(actDate, actPrec, actCal), end: actHasEnd && actEndDate.trim() ? buildDateInput(actEndDate, actEndPrec, actEndCal) : null, share_percent: actShare.trim() === "" ? null : Number(actShare.trim()), transition_type: actTransition, evidence_note: actNote.trim() || null, source: actSource.trim() || null });
        setNotice({ text: L("Ownership period updated.", "دوره مالکیت ویرایش شد."), ok: true });
      }
      setAction({ kind: "none" }); await load(); onChanged?.();
    } catch (err) { setNotice({ text: (err as Error).message, ok: false }); }
    finally { setBusy(false); }
  };

  const confirmDelete = async (periodId: number) => {
    setBusy(true); setNotice(null);
    try { await platform.admin.horses.deleteOwnershipPeriod(horseId, periodId); setAction({ kind: "none" }); await load(); onChanged?.(); setNotice({ text: L("Ownership period removed.", "دوره مالکیت حذف شد."), ok: true }); }
    catch (err) { setNotice({ text: (err as Error).message, ok: false }); }
    finally { setBusy(false); }
  };

  const currentCount = summary?.current_count ?? periods.filter((p) => !p.end_value).length;
  const formerCount = summary?.former_count ?? periods.filter((p) => Boolean(p.end_value)).length;
  const currentPct = summary?.declared_current_share_percent ?? 0;

  return (
    <section className="curation-subpanel own-timeline-editor" aria-label={L("Ownership timeline and share history", "جدول زمانی مالکیت و تاریخچه سهم")}>
      <div className="curation-subpanel-head">
        <div>
          <h4>{L("Ownership Timeline & Share History", "جدول زمانی مالکیت و تاریخچه سهم")}</h4>
          <p className="curation-subpanel-meta">{L(`${currentCount} current · ${formerCount} former · ${currentPct}% declared active`, `${currentCount} مالک فعلی · ${formerCount} مالک پیشین · ${currentPct}٪ سهم فعلی ثبت‌شده`)}</p>
        </div>
        {canEdit && (
          <button type="button" className="curation-secondary-btn" onClick={() => { setAction({ kind: "none" }); setNotice(null); if (!adding) resetAddForm(); setAdding((v) => !v); }}>
            {adding ? L("Cancel", "انصراف") : L("+ Record ownership period", "+ ثبت دوره مالکیت")}
          </button>
        )}
      </div>
      {periods.length > 0 && currentCount > 0 && (
        <div className="own-share-meter">
          <div className="own-share-meter-track"><div className={`own-share-meter-fill${currentPct > 100 ? " is-over" : Math.abs(currentPct - 100) <= 0.01 ? " is-full" : ""}`} style={{ width: `${Math.min(100, Math.max(0, currentPct))}%` }} /></div>
          <small>{Math.abs(currentPct - 100) <= 0.01 && !summary?.has_unreported_current_share ? L("100% allocated", "۱۰۰٪ تخصیص‌یافته") : L(`${formatSharePercent(currentPct, locale)} allocated across active owners`, `${formatSharePercent(currentPct, locale)} تخصیص‌یافته بین مالکان فعلی`)}</small>
        </div>
      )}
      {notice && <p className={`curation-inline-notice ${notice.ok ? "is-ok" : "is-err"}`} role="status">{notice.text}</p>}
      {adding && (
        <form className="own-form-card" onSubmit={(e) => void submitCreate(e)}>
          <div className="own-picker-wrap">
            <label className="own-field-label">{L("Owner (person / club / farm)", "مالک (شخص / باشگاه / مزرعه)")}</label>
            {selectedPerson ? (
              <div className="own-selected-person">
                <span dir="auto"><strong>{selectedPerson.name_native || selectedPerson.name_latin}</strong>{selectedPerson.name_latin && selectedPerson.name_native ? ` · ${selectedPerson.name_latin}` : ""} #{selectedPerson.id}</span>
                <button type="button" className="curation-secondary-btn" onClick={() => setSelectedPerson(null)}>{L("Change", "تغییر")}</button>
              </div>
            ) : (
              <>
                <input dir="auto" value={personQuery} onChange={(e) => setPersonQuery(e.target.value)} placeholder={L("Search directory by name…", "جست‌وجوی نام در سامانه…")} />
                {searching && <small className="own-muted">{L("Searching…", "در حال جست‌وجو…")}</small>}
                {personHits.length > 0 && (
                  <div className="curation-person-hits">
                    {personHits.map((hit) => (
                      <button key={hit.id} type="button" onClick={() => { setSelectedPerson(hit); setPersonHits([]); }}>
                        <span dir="auto">{hit.name_native || hit.name_latin}</span>
                        {hit.name_latin && hit.name_native && <small dir="ltr">{hit.name_latin}</small>}
                        <small>#{hit.id}</small>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <DateTripleFields label={L("Start date", "تاریخ شروع")} value={startValue} calendar={startCal} precision={startPrec} locale={locale} onValue={setStartValue} onCalendar={setStartCal} onPrecision={setStartPrec} required />
          <label className="own-check"><input type="checkbox" checked={hasEnd} onChange={(e) => setHasEnd(e.target.checked)} /><span>{L("Former owner (add end date)", "مالک پیشین (دارای تاریخ پایان)")}</span></label>
          {hasEnd && <DateTripleFields label={L("End date", "تاریخ پایان")} value={endValue} calendar={endCal} precision={endPrec} locale={locale} onValue={setEndValue} onCalendar={setEndCal} onPrecision={setEndPrec} required />}
          <div className="own-inline-grid">
            <div><label className="own-field-label">{L("Share % (optional)", "درصد سهم (اختیاری)")}</label><input type="number" min="0.01" max="100" step="0.01" dir="ltr" value={shareInput} onChange={(e) => setShareInput(e.target.value)} placeholder="50" /></div>
            <div><label className="own-field-label">{L("Event type", "نوع رویداد")}</label><select value={transitionType} onChange={(e) => setTransitionType(e.target.value as OwnershipTransitionType)}>{TRANSITION_OPTIONS.map((t) => <option key={t} value={t}>{TRANSITION_LABELS[t][locale === "fa" ? "fa" : "en"]}</option>)}</select></div>
          </div>
          <div className="own-inline-grid">
            <div><label className="own-field-label">{L("Source (optional)", "منبع (اختیاری)")}</label><input value={source} onChange={(e) => setSource(e.target.value)} placeholder={L("Contract / Studbook / Passport", "قولنامه / تبارنامه / پاسپورت")} /></div>
            <div><label className="own-field-label">{L("Evidence note (staff only)", "یادداشت مستند (داخلی)")}</label><input value={evidenceNote} onChange={(e) => setEvidenceNote(e.target.value)} placeholder={L("Optional note…", "توضیح اختیاری…")} /></div>
          </div>
          <div className="own-form-actions">
            <button type="submit" className="primary" disabled={busy}>{busy ? L("Saving…", "در حال ثبت…") : L("Save ownership period", "ثبت دوره مالکیت")}</button>
            <button type="button" className="curation-secondary-btn" onClick={() => setAdding(false)}>{L("Cancel", "انصراف")}</button>
          </div>
        </form>
      )}
      {loading ? <p className="curation-subpanel-meta">{L("Loading ownership timeline…", "در حال بارگذاری جدول زمانی…")}</p> : periods.length === 0 ? (
        <p className="curation-subpanel-meta">{L("No dated ownership timeline events recorded yet. Add periods above to track acquisitions, transfers, and % share changes over time.", "هنوز تاریخچه زمان‌بندی‌شده‌ای برای مالکیت ثبت نشده است. با ثبت دوره‌ها در بالا می‌توانید زمان شروع، پایان و تغییر درصد سهم را ردیابی کنید.")}</p>
      ) : (
        <ol className="own-timeline-list">
          {periods.map((p) => {
            const isCurrent = p.is_current ?? !p.end_value;
            const deltaText = formatShareDelta(p.share_delta_percent, locale);
            const displayName = locale === "fa" ? (p.owner_name_native || p.owner_name_latin || `#${p.owner_person_id}`) : (p.owner_name_latin || p.owner_name_native || `#${p.owner_person_id}`);
            const isActiveAction = (action.kind === "close" || action.kind === "change_share" || action.kind === "edit") && action.period.id === p.id;
            return (
              <li key={p.id} className={`own-timeline-item${isCurrent ? " is-current" : " is-former"}`}>
                <span className="own-timeline-dot" aria-hidden="true" />
                <div className="own-timeline-body">
                  <div className="own-timeline-top">
                    <strong dir="auto">{displayName}</strong>
                    <span className={`own-badge ${isCurrent ? "is-current" : "is-former"}`}>{isCurrent ? L("Current", "فعلی") : L("Former", "پیشین")}</span>
                    <span className="own-badge is-kind">{transitionLabel(p.transition_type, locale)}</span>
                    <span className="own-badge is-share">{formatSharePercent(p.share_percent, locale)}</span>
                    {deltaText && <span className={`own-badge ${(p.share_delta_percent ?? 0) > 0 ? "is-up" : "is-down"}`}>{deltaText}</span>}
                  </div>
                  <div className="own-timeline-dates">
                    <span dir="auto">{formatPeriodRange(p, locale)}</span>
                    {p.superseded_by_period_id && <small className="own-muted">· {L(`Superseded by #${p.superseded_by_period_id}`, `جایگزین‌شده با #${p.superseded_by_period_id}`)}</small>}
                  </div>
                  {(p.source || p.evidence_note) && <div className="own-timeline-meta">{p.source && <span><strong>{L("Source", "منبع")}:</strong> {p.source}</span>}{p.evidence_note && <span>{p.evidence_note}</span>}</div>}
                  {canEdit && (
                    <div className="own-timeline-actions">
                      {isCurrent && <><button type="button" className="curation-secondary-btn" onClick={() => openAction("change_share", p)}>{L("Change %", "تغییر سهم")}</button><button type="button" className="curation-secondary-btn" onClick={() => openAction("close", p)}>{L("End ownership", "پایان مالکیت")}</button></>}
                      <button type="button" className="curation-secondary-btn" onClick={() => openAction("edit", p)}>{L("Edit", "ویرایش")}</button>
                      {action.kind === "confirm_delete" && action.periodId === p.id ? (
                        <><button type="button" className="curation-secondary-btn is-danger" disabled={busy} onClick={() => void confirmDelete(p.id)}>{L("Confirm delete", "تأیید حذف")}</button><button type="button" className="curation-secondary-btn" onClick={() => setAction({ kind: "none" })}>{L("Cancel", "انصراف")}</button></>
                      ) : (
                        <button type="button" className="curation-secondary-btn is-danger" onClick={() => setAction({ kind: "confirm_delete", periodId: p.id })}>{L("Delete", "حذف")}</button>
                      )}
                    </div>
                  )}
                  {isActiveAction && (
                    <form className="own-form-card is-inline" onSubmit={(e) => void submitInlineAction(e)}>
                      <DateTripleFields label={action.kind === "close" ? L("End date", "تاریخ پایان") : action.kind === "change_share" ? L("Effective date", "تاریخ تغییر سهم") : L("Start date", "تاریخ شروع")} value={actDate} calendar={actCal} precision={actPrec} locale={locale} onValue={setActDate} onCalendar={setActCal} onPrecision={setActPrec} required />
                      {action.kind === "edit" && <><label className="own-check"><input type="checkbox" checked={actHasEnd} onChange={(e) => setActHasEnd(e.target.checked)} /><span>{L("Has end date", "دارای تاریخ پایان")}</span></label>{actHasEnd && <DateTripleFields label={L("End date", "تاریخ پایان")} value={actEndDate} calendar={actEndCal} precision={actEndPrec} locale={locale} onValue={setActEndDate} onCalendar={setActEndCal} onPrecision={setActEndPrec} required />}</>}
                      {(action.kind === "change_share" || action.kind === "edit") && <div><label className="own-field-label">{action.kind === "change_share" ? L("New share %", "درصد سهم جدید") : L("Share %", "درصد سهم")}</label><input type="number" min="0.01" max="100" step="0.01" dir="ltr" value={actShare} onChange={(e) => setActShare(e.target.value)} required={action.kind === "change_share"} /></div>}
                      {(action.kind === "close" || action.kind === "edit") && <div><label className="own-field-label">{L("Event type", "نوع رویداد")}</label><select value={actTransition} onChange={(e) => setActTransition(e.target.value as OwnershipTransitionType)}>{TRANSITION_OPTIONS.map((t) => <option key={t} value={t}>{TRANSITION_LABELS[t][locale === "fa" ? "fa" : "en"]}</option>)}</select></div>}
                      <div className="own-inline-grid"><input value={actSource} onChange={(e) => setActSource(e.target.value)} placeholder={L("Source…", "منبع…")} /><input value={actNote} onChange={(e) => setActNote(e.target.value)} placeholder={L("Evidence note…", "یادداشت…")} /></div>
                      <div className="own-form-actions"><button type="submit" className="primary" disabled={busy}>{busy ? L("Saving…", "در حال ثبت…") : L("Apply", "اعمال")}</button><button type="button" className="curation-secondary-btn" onClick={() => setAction({ kind: "none" })}>{L("Cancel", "انصراف")}</button></div>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
