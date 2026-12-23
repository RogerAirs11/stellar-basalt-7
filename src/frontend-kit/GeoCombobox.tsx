import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { normalizeText } from "../search/normalize";
import { phoneticSkeletonToken } from "../search/phonetic";
import type { UiLocale } from "../shared/uiLocale";

export interface GeoProvinceItem { code: string; name_fa: string; name_en: string; }
export interface GeoCityItem { code: string; province_code: string; name_fa: string; name_en: string; legacy_place_code?: string | null; }

interface GeoComboboxProps {
  kind: "province" | "city";
  name: string;
  label: string;
  codeValue: string;
  textValue: string;
  provinces: GeoProvinceItem[];
  cities: GeoCityItem[];
  selectedProvinceCode?: string;
  locale: UiLocale;
  disabled?: boolean;
  isDirty?: boolean;
  onSelectProvince?: (province: GeoProvinceItem | null, freeText?: string) => void;
  onSelectCity?: (city: GeoCityItem | null, province: GeoProvinceItem | null, freeText?: string) => void;
  L: (en: string, fa: string) => string;
}

export function GeoCombobox({ kind, name, label, codeValue, textValue, provinces, cities, selectedProvinceCode, locale, disabled = false, isDirty = false, onSelectProvince, onSelectCity, L }: GeoComboboxProps) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(textValue);
  const [activeIndex, setActiveIndex] = useState(0);
  const provinceByCode = useMemo(() => new Map(provinces.map((p) => [p.code, p])), [provinces]);

  useEffect(() => { if (!open) setQuery(textValue); }, [textValue, open]);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const options = useMemo(() => {
    const q = normalizeText(query);
    const qSkel = q.length >= 2 ? phoneticSkeletonToken(q) : "";
    if (kind === "province") {
      return provinces.filter((p) => {
        if (!q) return true;
        if (normalizeText(`${p.name_fa} ${p.name_en} ${p.code}`).includes(q)) return true;
        return qSkel.length >= 2 && (phoneticSkeletonToken(p.name_fa).startsWith(qSkel) || phoneticSkeletonToken(p.name_en).startsWith(qSkel));
      }).slice(0, 40).map((p) => ({
        key: p.code, primary: locale === "fa" ? p.name_fa : p.name_en, secondary: locale === "fa" ? p.name_en : p.name_fa, code: p.code, province: p, city: null as GeoCityItem | null,
      }));
    }
    const baseCities = selectedProvinceCode ? cities.filter((c) => c.province_code === selectedProvinceCode) : cities;
    const matchCity = (c: GeoCityItem) => {
      if (!q) return true;
      const prov = provinceByCode.get(c.province_code);
      const haystack = selectedProvinceCode
        ? `${c.name_fa} ${c.name_en} ${c.code} ${c.legacy_place_code ?? ""}`
        : `${c.name_fa} ${c.name_en} ${c.code} ${c.legacy_place_code ?? ""} ${prov?.name_fa ?? ""} ${prov?.name_en ?? ""}`;
      if (normalizeText(haystack).includes(q)) return true;
      return qSkel.length >= 2 && (phoneticSkeletonToken(c.name_fa).startsWith(qSkel) || phoneticSkeletonToken(c.name_en).startsWith(qSkel));
    };
    const filtered = baseCities.filter(matchCity);
    return filtered.slice(0, 45).map((c) => {
      const prov = provinceByCode.get(c.province_code) ?? null;
      return {
        key: c.code,
        primary: locale === "fa" ? c.name_fa : c.name_en,
        secondary: [locale === "fa" ? c.name_en : c.name_fa, prov ? (locale === "fa" ? prov.name_fa : prov.name_en) : ""].filter(Boolean).join(" · "),
        code: c.code, province: prov, city: c,
      };
    });
  }, [kind, query, provinces, cities, selectedProvinceCode, provinceByCode, locale]);

  const commit = (opt: (typeof options)[number]) => {
    setQuery(opt.primary); setOpen(false);
    if (kind === "province") onSelectProvince?.(opt.province, opt.primary);
    else onSelectCity?.(opt.city, opt.province, opt.primary);
  };

  return (
    <div ref={wrapRef} className={`geo-combo${isDirty ? " is-dirty" : ""}`}>
      <span className="curation-field-label">
        <span>{label}</span>
        {codeValue && <code className="geo-combo-code">{codeValue}</code>}
        {isDirty && <em className="curation-dirty-dot">{L("modified", "تغییریافته")}</em>}
      </span>
      <div className="geo-combo-control">
        <input name={name} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={listId} value={query} dir="auto" readOnly={disabled}
          placeholder={kind === "province" ? L("Search province (FA / EN / code)", "جست‌وجوی استان (فارسی / انگلیسی / کد)") : L("Search city (FA / EN / Finglish)", "جست‌وجوی شهر (فارسی / انگلیسی / فینگلیش)")}
          onFocus={() => { if (!disabled) setOpen(true); }}
          onChange={(e) => { const v = e.target.value; setQuery(v); setActiveIndex(0); setOpen(true); if (kind === "province") onSelectProvince?.(null, v); else onSelectCity?.(null, null, v); }}
          onKeyDown={(e) => {
            if (!open && (e.key === "ArrowDown" || e.key === "Enter")) { setOpen(true); return; }
            if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex((i) => Math.min(options.length - 1, i + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex((i) => Math.max(0, i - 1)); }
            else if (e.key === "Enter" && open && options[activeIndex]) { e.preventDefault(); commit(options[activeIndex]); }
            else if (e.key === "Escape") setOpen(false);
          }}
        />
        {(query || codeValue) && !disabled && (
          <button type="button" className="geo-combo-clear" aria-label={L("Clear", "پاک کردن")} onClick={() => { setQuery(""); setOpen(false); if (kind === "province") onSelectProvince?.(null, ""); else onSelectCity?.(null, null, ""); }}>×</button>
        )}
      </div>
      {open && !disabled && (
        <ul id={listId} role="listbox" className="geo-combo-menu">
          {options.length === 0
            ? <li className="geo-combo-empty">{kind === "city" && selectedProvinceCode ? L("No city matched in the selected province — custom text will be kept.", "شهری با این نام در استان انتخاب‌شده یافت نشد؛ متن دلخواه حفظ می‌شود.") : L("No dictionary match — custom text will be kept.", "موردی در فرهنگ مکان‌ها یافت نشد؛ متن دلخواه حفظ می‌شود.")}</li>
            : options.map((opt, idx) => (
              <li key={opt.key} role="option" aria-selected={opt.code === codeValue || idx === activeIndex} className={idx === activeIndex ? "is-highlighted" : undefined}
                onMouseEnter={() => setActiveIndex(idx)} onMouseDown={(e) => { e.preventDefault(); commit(opt); }}>
                <div className="geo-combo-opt-main"><strong dir="auto">{opt.primary}</strong><small dir="auto">{opt.secondary}</small></div>
                <span className="geo-combo-opt-code">{opt.code}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
