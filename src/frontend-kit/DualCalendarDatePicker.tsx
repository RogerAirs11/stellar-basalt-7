import React, { useMemo, useState } from "react";
import {
  GREGORIAN_MONTHS_EN,
  SOLAR_HIJRI_MONTH_NAMES_FA,
  formatRegistryDate,
  isGregorianLeapYear,
  isSolarHijriLeapYear,
  parseRegistryDate,
  toGregorian,
  toPersianDigits,
  toSolarHijri,
  type CalendarSystem,
  type DatePrecision,
  type RegistryDate,
} from "../registry/dates";
import { toAsciiDigits } from "../shared/numerals";
import type { UiLocale } from "../shared/uiLocale";

export interface DualDateValue {
  value: string;
  precision: DatePrecision | "";
  calendar: CalendarSystem | "";
}

interface DualCalendarDatePickerProps {
  namePrefix: string;
  label: string;
  value: DualDateValue;
  locale: UiLocale;
  disabled?: boolean;
  maxGregorianYear?: number;
  onChange: (next: DualDateValue, gregorianYearHint?: number | null) => void;
  L: (en: string, fa: string) => string;
}

interface DateParts { year: number; month: number; day: number; }

const SHAMSI_MONTHS_EN = ["Farvardin","Ordibehesht","Khordad","Tir","Mordad","Shahrivar","Mehr","Aban","Azar","Dey","Bahman","Esfand"];
const GREGORIAN_MONTHS_FA = ["ژانویه","فوریه","مارس","آوریل","مه","ژوئن","ژوئیه","اوت","سپتامبر","اکتبر","نوامبر","دسامبر"];
const SHAMSI_WEEKDAYS_FA = ["ش","ی","د","س","چ","پ","ج"];
const SHAMSI_WEEKDAYS_EN = ["Sa","Su","Mo","Tu","We","Th","Fr"];
const GREG_WEEKDAYS_EN = ["Su","Mo","Tu","We","Th","Fr","Sa"];
const GREG_WEEKDAYS_FA = ["ی","د","س","چ","پ","ج","ش"];

function pad2(n: number): string { return String(n).padStart(2, "0"); }
function displayDateToken(raw: string, cal: CalendarSystem, locale: UiLocale): string {
  const sep = cal === "solar_hijri" && locale === "fa" ? raw.replace(/-/g, "/") : raw;
  return locale === "fa" ? toPersianDigits(sep) : sep;
}
function displayDigits(raw: string | number, locale: UiLocale): string {
  return locale === "fa" ? toPersianDigits(String(raw)) : String(raw);
}
function splitParts(date: RegistryDate): DateParts {
  const segs = date.value.split("-").map(Number);
  return { year: segs[0] || 1400, month: segs[1] || 1, day: segs[2] || 1 };
}
function gregorianDaysInMonth(gy: number, gm: number): number {
  if (gm === 2) return isGregorianLeapYear(gy) ? 29 : 28;
  return [4, 6, 9, 11].includes(gm) ? 30 : 31;
}
function shamsiDaysInMonth(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isSolarHijriLeapYear(jy) ? 30 : 29;
}
function gregorianWeekday(gy: number, gm: number, gd: number): number {
  return new Date(Date.UTC(gy, gm - 1, gd)).getUTCDay();
}
function shamsiWeekday(jy: number, jm: number, jd: number): number {
  const g = toGregorian(jy, jm, jd);
  return (gregorianWeekday(g.gy, g.gm, g.gd) + 1) % 7;
}
function convertBetweenCalendars(current: DualDateValue, targetCal: CalendarSystem, maxGregorianYear: number): { next: DualDateValue; gregorianYearHint: number | null } {
  const fromCal: CalendarSystem = current.calendar === "solar_hijri" ? "solar_hijri" : "gregorian";
  const precision: DatePrecision = current.precision === "day" || current.precision === "month" || current.precision === "year" ? current.precision : "day";
  if (!current.value.trim()) return { next: { ...current, calendar: targetCal, precision }, gregorianYearHint: null };
  if (fromCal === targetCal) return { next: { ...current, calendar: targetCal }, gregorianYearHint: null };
  const parsed = parseRegistryDate({ value: toAsciiDigits(current.value.trim()).replace(/[\/\u2010-\u2014]/g, "-"), precision, calendar: fromCal }, maxGregorianYear);
  if (!parsed.ok) return { next: { ...current, calendar: targetCal }, gregorianYearHint: null };
  const d = splitParts(parsed.date);
  if (precision === "year") {
    const startYear = targetCal === "solar_hijri" ? toSolarHijri(d.year, 3, 22).jy : toGregorian(d.year, 1, 1).gy;
    return { next: { value: String(startYear), precision: "year", calendar: targetCal }, gregorianYearHint: targetCal === "gregorian" ? startYear : toGregorian(startYear, 1, 1).gy };
  }
  if (precision === "month") {
    if (targetCal === "solar_hijri") {
      const sh = toSolarHijri(d.year, d.month, 1);
      return { next: { value: `${sh.jy}-${pad2(sh.jm)}`, precision: "month", calendar: "solar_hijri" }, gregorianYearHint: parsed.gregorianYear };
    }
    const g = toGregorian(d.year, d.month, 1);
    return { next: { value: `${g.gy}-${pad2(g.gm)}`, precision: "month", calendar: "gregorian" }, gregorianYearHint: g.gy };
  }
  if (targetCal === "solar_hijri") {
    const sh = toSolarHijri(d.year, d.month, d.day);
    return { next: { value: `${sh.jy}-${pad2(sh.jm)}-${pad2(sh.jd)}`, precision: "day", calendar: "solar_hijri" }, gregorianYearHint: d.year };
  }
  const g = toGregorian(d.year, d.month, d.day);
  return { next: { value: `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`, precision: "day", calendar: "gregorian" }, gregorianYearHint: g.gy };
}
function getTodayParts() {
  const now = new Date();
  const gy = now.getUTCFullYear(); const gm = now.getUTCMonth() + 1; const gd = now.getUTCDate();
  const sh = toSolarHijri(gy, gm, gd);
  return { gy, gm, gd, jy: sh.jy, jm: sh.jm, jd: sh.jd };
}
function getTodayView(calendar: CalendarSystem): { year: number; month: number } {
  const t = getTodayParts();
  return calendar === "solar_hijri" ? { year: t.jy, month: t.jm } : { year: t.gy, month: t.gm };
}

export function DualCalendarDatePicker({ namePrefix, label, value, locale, disabled = false, maxGregorianYear = new Date().getUTCFullYear() + 1, onChange, L }: DualCalendarDatePickerProps) {
  const activeCal: CalendarSystem = value.calendar === "solar_hijri" ? "solar_hijri" : "gregorian";
  const activePrecision: DatePrecision = value.precision === "day" || value.precision === "month" || value.precision === "year" ? value.precision : "year";
  const parsedRes = useMemo(() => {
    const raw = toAsciiDigits(value.value.trim()).replace(/[\/\u2010-\u2014]/g, "-");
    if (!raw) return null;
    const res = parseRegistryDate({ value: raw, precision: activePrecision, calendar: activeCal }, maxGregorianYear);
    return res.ok ? res : null;
  }, [value.value, activePrecision, activeCal, maxGregorianYear]);
  const parsedParts = useMemo(() => (parsedRes ? splitParts(parsedRes.date) : null), [parsedRes]);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ year: number; month: number }>(() => (parsedParts ? { year: parsedParts.year, month: parsedParts.month } : getTodayView(activeCal)));
  const syncViewFor = (nextCal: CalendarSystem, nextValue: string, nextPrec: DatePrecision) => {
    const raw = toAsciiDigits(nextValue.trim()).replace(/[\/\u2010-\u2014]/g, "-");
    const res = raw ? parseRegistryDate({ value: raw, precision: nextPrec, calendar: nextCal }, maxGregorianYear) : null;
    if (res && res.ok) { const p = splitParts(res.date); setView({ year: p.year, month: p.month }); }
    else setView(getTodayView(nextCal));
  };
  const formatted = useMemo(() => (parsedRes ? formatRegistryDate(parsedRes.date, parsedRes.date.calendar, locale === "fa" ? "fa" : "en") : null), [parsedRes, locale]);
  const counterpartRange = useMemo(() => {
    if (!parsedRes || !parsedParts) return null;
    const { precision, calendar } = parsedRes.date;
    const { year, month, day } = parsedParts;
    const fmtSh = (v: string) => displayDateToken(v, "solar_hijri", locale);
    const fmtGr = (v: string) => displayDateToken(v, "gregorian", locale);
    if (precision === "day") {
      if (calendar === "gregorian") { const sh = toSolarHijri(year, month, day); return { label: L("Shamsi", "شمسی"), text: fmtSh(`${sh.jy}-${pad2(sh.jm)}-${pad2(sh.jd)}`) }; }
      const g = toGregorian(year, month, day); return { label: L("Miladi", "میلادی"), text: fmtGr(`${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`) };
    }
    if (precision === "year") {
      if (calendar === "gregorian") { const s1 = toSolarHijri(year, 1, 1).jy; const s2 = toSolarHijri(year, 12, 31).jy; return { label: L("Shamsi", "شمسی"), text: displayDigits(s1 === s2 ? s1 : `${s1}–${s2}`, locale) }; }
      const g1 = toGregorian(year, 1, 1).gy; const g2 = toGregorian(year, 12, shamsiDaysInMonth(year, 12)).gy; return { label: L("Miladi", "میلادی"), text: displayDigits(g1 === g2 ? g1 : `${g1}–${g2}`, locale) };
    }
    const days = calendar === "solar_hijri" ? shamsiDaysInMonth(year, month) : gregorianDaysInMonth(year, month);
    if (calendar === "gregorian") {
      const a = toSolarHijri(year, month, 1); const b = toSolarHijri(year, month, days);
      const l = fmtSh(`${a.jy}-${pad2(a.jm)}`); const r = fmtSh(`${b.jy}-${pad2(b.jm)}`);
      return { label: L("Shamsi", "شمسی"), text: l === r ? l : `${l} – ${r}` };
    }
    const a = toGregorian(year, month, 1); const b = toGregorian(year, month, days);
    const l = fmtGr(`${a.gy}-${pad2(a.gm)}`); const r = fmtGr(`${b.gy}-${pad2(b.gm)}`);
    return { label: L("Miladi", "میلادی"), text: l === r ? l : `${l} – ${r}` };
  }, [parsedRes, parsedParts, L, locale]);
  const handleToggleOpen = () => { if (disabled) return; if (!open) syncViewFor(activeCal, value.value, activePrecision); setOpen((p) => !p); };
  const handleCalendarSwitch = (nextCal: CalendarSystem) => {
    if (disabled || nextCal === activeCal) return;
    const { next, gregorianYearHint } = convertBetweenCalendars(value, nextCal, maxGregorianYear);
    onChange(next, gregorianYearHint);
    syncViewFor(nextCal, next.value, (next.precision || "day") as DatePrecision);
  };
  const handlePrecisionChange = (nextPrec: DatePrecision) => {
    if (disabled) return;
    let nextVal = value.value.trim();
    if (parsedParts) {
      if (nextPrec === "year") nextVal = String(parsedParts.year);
      else if (nextPrec === "month") nextVal = `${parsedParts.year}-${pad2(parsedParts.month)}`;
      else nextVal = `${parsedParts.year}-${pad2(parsedParts.month)}-${pad2(parsedParts.day)}`;
    }
    onChange({ value: nextVal, precision: nextPrec, calendar: activeCal }, parsedRes?.gregorianYear ?? null);
  };
  const handlePickDay = (y: number, m: number, d: number) => {
    onChange({ value: `${y}-${pad2(m)}-${pad2(d)}`, precision: "day", calendar: activeCal }, activeCal === "solar_hijri" ? toGregorian(y, m, d).gy : y);
    setOpen(false);
  };
  const handlePickMonth = (y: number, m: number) => {
    onChange({ value: `${y}-${pad2(m)}`, precision: "month", calendar: activeCal }, activeCal === "solar_hijri" ? toGregorian(y, m, 1).gy : y);
    setOpen(false);
  };
  const handlePickYear = (y: number) => {
    onChange({ value: String(y), precision: "year", calendar: activeCal }, activeCal === "solar_hijri" ? toGregorian(y, 1, 1).gy : y);
    setOpen(false);
  };
  const shiftMonth = (delta: number) => setView((prev) => {
    let m = prev.month + delta; let y = prev.year;
    while (m < 1) { m += 12; y -= 1; } while (m > 12) { m -= 12; y += 1; }
    return { year: y, month: m };
  });
  const daysInView = activeCal === "solar_hijri" ? shamsiDaysInMonth(view.year, view.month) : gregorianDaysInMonth(view.year, view.month);
  const firstWeekday = activeCal === "solar_hijri" ? shamsiWeekday(view.year, view.month, 1) : gregorianWeekday(view.year, view.month, 1);
  const monthNames = activeCal === "solar_hijri" ? (locale === "fa" ? SOLAR_HIJRI_MONTH_NAMES_FA : SHAMSI_MONTHS_EN) : (locale === "fa" ? GREGORIAN_MONTHS_FA : GREGORIAN_MONTHS_EN);
  const weekdays = activeCal === "solar_hijri" ? (locale === "fa" ? SHAMSI_WEEKDAYS_FA : SHAMSI_WEEKDAYS_EN) : (locale === "fa" ? GREG_WEEKDAYS_FA : GREG_WEEKDAYS_EN);
  const today = getTodayParts();
  const tY = activeCal === "solar_hijri" ? today.jy : today.gy;
  const tM = activeCal === "solar_hijri" ? today.jm : today.gm;
  const tD = activeCal === "solar_hijri" ? today.jd : today.gd;
  const rawPlaceholder = activePrecision === "year" ? (activeCal === "solar_hijri" ? "1402" : "2023") : activePrecision === "month" ? (activeCal === "solar_hijri" ? "1402-05" : "2023-08") : (activeCal === "solar_hijri" ? "1402-05-14" : "2023-08-05");
  const placeholder = displayDateToken(rawPlaceholder, activeCal, locale);
  const displayedInputValue = displayDateToken(value.value, activeCal, locale);
  const isRtl = locale === "fa";
  const yearOptions = Array.from({ length: 12 }, (_, i) => view.year - 5 + i);

  return (
    <div className="dual-cal-picker">
      <div className="dual-cal-controls">
        <div className="dual-cal-row-top">
          <div className="dual-cal-toggle" role="group" aria-label={L("Calendar system", "سیستم تقویم")}>
            <button type="button" className={value.calendar === "solar_hijri" ? "is-active" : undefined} disabled={disabled} onClick={() => handleCalendarSwitch("solar_hijri")}>{L("Shamsi", "شمسی")}</button>
            <button type="button" className={value.calendar === "gregorian" ? "is-active" : undefined} disabled={disabled} onClick={() => handleCalendarSwitch("gregorian")}>{L("Miladi", "میلادی")}</button>
          </div>
          <select name={`${namePrefix}_precision`} aria-label={`${label} — ${L("Precision", "دقت")}`} value={value.precision === "" ? "" : activePrecision} disabled={disabled} onChange={(e) => handlePrecisionChange(e.target.value as DatePrecision)}>
            {value.precision === "" && <option value="">{L("Unspecified", "نامشخص")}</option>}
            <option value="day">{L("Exact day", "روز دقیق")}</option>
            <option value="month">{L("Month only", "فقط ماه")}</option>
            <option value="year">{L("Year only", "فقط سال")}</option>
          </select>
        </div>
        <div className="dual-cal-input-wrap">
          <input name={`${namePrefix}_value`} value={displayedInputValue} inputMode="numeric" dir={locale === "fa" && activeCal === "solar_hijri" ? "rtl" : "ltr"} readOnly={disabled} placeholder={placeholder} aria-label={label}
            onChange={(e) => {
              const raw = e.target.value;
              const clean = toAsciiDigits(raw.trim()).replace(/[\/\u2010-\u2014]/g, "-");
              const res = clean ? parseRegistryDate({ value: clean, precision: activePrecision, calendar: activeCal }, maxGregorianYear) : null;
              onChange({ value: raw, precision: activePrecision, calendar: activeCal }, res && res.ok ? res.gregorianYear : undefined);
            }}
          />
          <button type="button" className="dual-cal-open-btn" disabled={disabled} aria-expanded={open} onClick={handleToggleOpen}>{open ? L("Hide", "بستن") : L("Calendar", "تقویم")}</button>
        </div>
      </div>
      <input type="hidden" name={`${namePrefix}_calendar`} value={value.calendar === "" ? "" : activeCal} />
      {counterpartRange && (
        <div className="dual-cal-readout" aria-live="polite">
          <span className="dual-cal-primary"><bdi>{formatted?.text ?? displayedInputValue}</bdi></span>
          <span className="dual-cal-sep">≈</span>
          <span className="dual-cal-secondary">{counterpartRange.label}: <strong><bdi>{counterpartRange.text}</bdi></strong></span>
        </div>
      )}
      {!parsedRes && value.value.trim() && (
        <small className="dual-cal-invalid" role="note">{L(`Enter a valid ${activeCal === "solar_hijri" ? "Shamsi" : "Miladi"} date (${placeholder}).`, `تاریخ معتبر ${activeCal === "solar_hijri" ? "شمسی" : "میلادی"} وارد کنید (${placeholder}).`)}</small>
      )}
      {open && !disabled && (
        <div className="dual-cal-popover" dir={locale === "fa" ? "rtl" : "ltr"}>
          <div className="dual-cal-nav">
            <button type="button" className="dual-cal-nav-btn" aria-label={L("Previous year", "سال قبل")} onClick={() => setView((v) => ({ ...v, year: v.year - 1 }))}>{isRtl ? "»" : "«"}</button>
            {activePrecision !== "year" && <button type="button" className="dual-cal-nav-btn" aria-label={L("Previous month", "ماه قبل")} onClick={() => shiftMonth(-1)}>{isRtl ? "›" : "‹"}</button>}
            <div className="dual-cal-title">
              {activePrecision !== "year" && <span className="dual-cal-month-label">{monthNames[view.month - 1]}</span>}
              <input type="text" inputMode="numeric" aria-label={L("Year", "سال")} className="dual-cal-year-input" value={displayDigits(view.year, locale)} dir={locale === "fa" ? "rtl" : "ltr"} onChange={(e) => { const y = Number(toAsciiDigits(e.target.value)); if (Number.isInteger(y) && y >= 1000 && y <= 2300) setView((v) => ({ ...v, year: y })); }} />
            </div>
            {activePrecision !== "year" && <button type="button" className="dual-cal-nav-btn" aria-label={L("Next month", "ماه بعد")} onClick={() => shiftMonth(1)}>{isRtl ? "‹" : "›"}</button>}
            <button type="button" className="dual-cal-nav-btn" aria-label={L("Next year", "سال بعد")} onClick={() => setView((v) => ({ ...v, year: v.year + 1 }))}>{isRtl ? "«" : "»"}</button>
          </div>
          {activePrecision === "day" && (
            <>
              <div className="dual-cal-weekdays">{weekdays.map((wd, idx) => <span key={idx} className={activeCal === "solar_hijri" ? (idx === 6 ? "is-weekend" : undefined) : (idx === 0 ? "is-weekend" : undefined)}>{wd}</span>)}</div>
              <div className="dual-cal-days">
                {Array.from({ length: firstWeekday }, (_, i) => <span key={`e-${i}`} />)}
                {Array.from({ length: daysInView }, (_, i) => {
                  const day = i + 1;
                  const isSel = Boolean(parsedParts && parsedParts.year === view.year && parsedParts.month === view.month && parsedParts.day === day);
                  const isT = view.year === tY && view.month === tM && day === tD;
                  const alt = activeCal === "solar_hijri" ? (() => { const g = toGregorian(view.year, view.month, day); return `${g.gm}/${g.gd}`; })() : (() => { const s = toSolarHijri(view.year, view.month, day); return `${s.jm}/${s.jd}`; })();
                  return <button key={day} type="button" className={`dual-cal-day${isSel ? " is-selected" : ""}${isT ? " is-today" : ""}${(activeCal === "solar_hijri" ? ((firstWeekday + i) % 7 === 6) : ((firstWeekday + i) % 7 === 0)) ? " is-weekend" : ""}`} onClick={() => handlePickDay(view.year, view.month, day)}><strong>{displayDigits(day, locale)}</strong><small dir="ltr">{displayDigits(alt, locale)}</small></button>;
                })}
              </div>
            </>
          )}
          {activePrecision === "month" && (
            <div className="dual-cal-months">{monthNames.map((mName, idx) => { const m = idx + 1; return <button key={m} type="button" className={parsedParts && parsedParts.year === view.year && parsedParts.month === m ? "is-selected" : undefined} onClick={() => handlePickMonth(view.year, m)}>{mName}</button>; })}</div>
          )}
          {activePrecision === "year" && (
            <div className="dual-cal-years">{yearOptions.map((y) => { const span = activeCal === "solar_hijri" ? `${toGregorian(y, 1, 1).gy}–${toGregorian(y, 12, shamsiDaysInMonth(y, 12)).gy}` : `${toSolarHijri(y, 1, 1).jy}–${toSolarHijri(y, 12, 31).jy}`; return <button key={y} type="button" className={parsedParts && parsedParts.year === y ? "is-selected" : undefined} onClick={() => handlePickYear(y)}><strong>{displayDigits(y, locale)}</strong><small dir="ltr">{displayDigits(span, locale)}</small></button>; })}</div>
          )}
          <div className="dual-cal-foot">
            <button type="button" onClick={() => { if (activePrecision === "day") handlePickDay(tY, tM, tD); else if (activePrecision === "month") handlePickMonth(tY, tM); else handlePickYear(tY); }}>{L("Today", "امروز")}</button>
            <button type="button" onClick={() => setOpen(false)}>{L("Close", "بستن")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
