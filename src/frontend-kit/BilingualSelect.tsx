import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { UiLocale } from "../shared/uiLocale";

export interface BilingualSelectOption {
  value: string;
  labelFa: string;
  labelEn?: string;
  swatchHex?: string | null;
  badge?: string;
}

/**
 * Strips redundant trailing Latin-only parentheticals from Persian labels
 * (e.g. "دورگه (Part Bred)" -> "دورگه", "اسب ورزشی (Sport)" -> "اسب ورزشی")
 * while keeping legitimate Persian parentheticals (e.g. "ابرش (کهر و سفید)") intact.
 */
export function stripRedundantLatinParen(raw: string): string {
  return raw.replace(/\s*\([A-Za-z][A-Za-z0-9\s\-/&.,]*\)\s*$/, "").trim();
}

export function formatCleanBilingualText(nameFa: string, nameEn: string, locale: UiLocale): string {
  const cleanFa = stripRedundantLatinParen(nameFa);
  const cleanEn = nameEn.trim();
  if (!cleanFa) return cleanEn;
  if (!cleanEn || cleanFa.toLowerCase() === cleanEn.toLowerCase()) return cleanFa;
  return locale === "fa" ? `${cleanFa}  (${cleanEn})` : `${cleanEn}  (${cleanFa})`;
}

interface BilingualSelectProps {
  name?: string;
  value: string;
  options: BilingualSelectOption[];
  placeholder: string;
  emptyOptionLabel?: string;
  locale: UiLocale;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (value: string) => void;
}

export function BilingualSelect({
  name,
  value,
  options,
  placeholder,
  emptyOptionLabel,
  locale,
  disabled = false,
  ariaLabel,
  onChange,
}: BilingualSelectProps) {
  const listId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const normalizedOptions = useMemo<BilingualSelectOption[]>(() => {
    const cleaned = options.map((opt) => ({
      ...opt,
      labelFa: stripRedundantLatinParen(opt.labelFa),
      labelEn: opt.labelEn?.trim() || undefined,
    }));
    const list: BilingualSelectOption[] = emptyOptionLabel !== undefined
      ? [{ value: "", labelFa: emptyOptionLabel, labelEn: undefined }]
      : [];
    return list.concat(cleaned);
  }, [options, emptyOptionLabel]);

  const selectedOption = useMemo(
    () => normalizedOptions.find((o) => o.value === value) ?? null,
    [normalizedOptions, value],
  );

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(0, normalizedOptions.findIndex((o) => o.value === value));
    setActiveIndex(idx);
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, normalizedOptions, value]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex]);

  const selectIndex = (idx: number) => {
    const opt = normalizedOptions[idx];
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(normalizedOptions.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(normalizedOptions.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectIndex(activeIndex);
    }
  };

  const isEmptySelection = !selectedOption || selectedOption.value === "";

  return (
    <div ref={wrapRef} className={`bilingual-select${open ? " is-open" : ""}${disabled ? " is-disabled" : ""}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        className="bilingual-select-trigger"
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
      >
        <span className="bilingual-select-value">
          {isEmptySelection ? (
            <span className="bilingual-select-placeholder">{selectedOption?.labelFa || placeholder}</span>
          ) : (
            <span className="bilingual-select-pair">
              {selectedOption.swatchHex !== undefined && (
                <span
                  className="ref-color-swatch bilingual-select-swatch"
                  style={selectedOption.swatchHex ? { backgroundColor: selectedOption.swatchHex } : undefined}
                  aria-hidden="true"
                />
              )}
              {locale === "fa" ? (
                <>
                  <strong className="bilingual-select-fa" dir="rtl">{selectedOption.labelFa}</strong>
                  {selectedOption.labelEn && selectedOption.labelEn.toLowerCase() !== selectedOption.labelFa.toLowerCase() && (
                    <span className="bilingual-select-en" dir="ltr">{selectedOption.labelEn}</span>
                  )}
                </>
              ) : (
                <>
                  <span className="bilingual-select-en is-primary" dir="ltr">{selectedOption.labelEn || selectedOption.labelFa}</span>
                  {selectedOption.labelEn && selectedOption.labelFa && selectedOption.labelEn.toLowerCase() !== selectedOption.labelFa.toLowerCase() && (
                    <strong className="bilingual-select-fa is-secondary" dir="rtl">{selectedOption.labelFa}</strong>
                  )}
                </>
              )}
            </span>
          )}
        </span>
        <ChevronDown className="bilingual-select-chevron" size={16} aria-hidden="true" />
      </button>

      {open && (
        <ul ref={listRef} id={listId} role="listbox" className="bilingual-select-menu">
          {normalizedOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            const isEmptyOpt = opt.value === "";
            return (
              <li
                key={opt.value || "__empty__"}
                data-idx={idx}
                role="option"
                aria-selected={isSelected}
                className={`bilingual-select-opt${isSelected ? " is-selected" : ""}${isActive ? " is-active" : ""}${isEmptyOpt ? " is-empty" : ""}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectIndex(idx);
                }}
              >
                <span className="bilingual-select-opt-body">
                  {isEmptyOpt ? (
                    <span className="bilingual-select-placeholder">{opt.labelFa}</span>
                  ) : (
                    <>
                      {opt.swatchHex !== undefined && (
                        <span
                          className="ref-color-swatch bilingual-select-swatch"
                          style={opt.swatchHex ? { backgroundColor: opt.swatchHex } : undefined}
                          aria-hidden="true"
                        />
                      )}
                      {locale === "fa" ? (
                        <>
                          <strong className="bilingual-select-fa" dir="rtl">{opt.labelFa}</strong>
                          {opt.labelEn && opt.labelEn.toLowerCase() !== opt.labelFa.toLowerCase() && (
                            <span className="bilingual-select-en" dir="ltr">{opt.labelEn}</span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="bilingual-select-en is-primary" dir="ltr">{opt.labelEn || opt.labelFa}</span>
                          {opt.labelEn && opt.labelFa && opt.labelEn.toLowerCase() !== opt.labelFa.toLowerCase() && (
                            <strong className="bilingual-select-fa is-secondary" dir="rtl">{opt.labelFa}</strong>
                          )}
                        </>
                      )}
                      {opt.badge && <span className="bilingual-select-badge">{opt.badge}</span>}
                    </>
                  )}
                </span>
                {isSelected && <Check className="bilingual-select-check" size={14} aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
