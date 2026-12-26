import type { HorseOwnershipPeriodRecord, OwnershipTransitionType } from "../contracts/platform";
import { formatRegistryDate, toPersianDigits, type CalendarSystem, type DatePrecision } from "../registry/dates";
import type { UiLocale } from "../shared/uiLocale";

export const TRANSITION_LABELS: Record<OwnershipTransitionType, { en: string; fa: string }> = {
  initial: { en: "Initial owner", fa: "مالک اولیه" },
  acquisition: { en: "Acquisition", fa: "تملک / خرید" },
  transfer: { en: "Transfer", fa: "انتقال مالکیت" },
  share_change: { en: "Share change", fa: "تغییر درصد سهم" },
  legacy_import: { en: "Legacy record", fa: "رکورد تاریخی" },
  correction: { en: "Correction", fa: "اصلاحیه" },
};

export function transitionLabel(value: string | null | undefined, locale: UiLocale): string {
  if (!value) return locale === "fa" ? "دوره مالکیت" : "Ownership";
  const found = TRANSITION_LABELS[value as OwnershipTransitionType];
  if (found) return found[locale === "fa" ? "fa" : "en"];
  return value.replaceAll("_", " ");
}

export function formatPeriodDate(value: string | null | undefined, precision: string | null | undefined, calendar: string | null | undefined, locale: UiLocale, outputCalendar?: CalendarSystem): string {
  if (!value) return "";
  const safePrecision: DatePrecision = precision === "day" || precision === "month" || precision === "year" ? precision : "year";
  const safeCalendar: CalendarSystem = calendar === "solar_hijri" || calendar === "gregorian" ? calendar : "gregorian";
  const targetCalendar: CalendarSystem = outputCalendar ?? (locale === "fa" ? "solar_hijri" : "gregorian");
  try {
    return formatRegistryDate({ value, precision: safePrecision, calendar: safeCalendar }, targetCalendar, locale === "fa" ? "fa" : "en").text;
  } catch {
    return locale === "fa" ? toPersianDigits(value) : value;
  }
}

export function formatPeriodRange(period: Pick<HorseOwnershipPeriodRecord, "start_value" | "start_precision" | "start_calendar" | "end_value" | "end_precision" | "end_calendar">, locale: UiLocale, outputCalendar?: CalendarSystem): string {
  const start = formatPeriodDate(period.start_value, period.start_precision, period.start_calendar, locale, outputCalendar);
  if (!period.end_value) return locale === "fa" ? `${start} تا اکنون` : `${start} – Present`;
  const end = formatPeriodDate(period.end_value, period.end_precision, period.end_calendar, locale, outputCalendar);
  return `${start} – ${end}`;
}

export function formatSharePercent(value: number | null | undefined, locale: UiLocale): string {
  if (value == null || !Number.isFinite(value)) return locale === "fa" ? "نامشخص" : "Unstated";
  const txt = Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  return locale === "fa" ? `${toPersianDigits(txt)}٪` : `${txt}%`;
}

export function formatShareDelta(delta: number | null | undefined, locale: UiLocale): string | null {
  if (delta == null || !Number.isFinite(delta) || Math.abs(delta) < 0.001) return null;
  const rounded = Math.round(delta * 100) / 100;
  const txt = `${rounded > 0 ? "+" : ""}${rounded}`;
  return locale === "fa" ? `${toPersianDigits(txt)}٪` : `${txt}%`;
}
