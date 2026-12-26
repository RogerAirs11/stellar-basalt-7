import { useEffect, useState } from "react";
import type { HorseOwnershipResponse, PlatformClient } from "../../contracts/platform";
import { useI18n } from "../i18n";
import { formatPeriodRange, formatShareDelta, formatSharePercent, transitionLabel } from "../../frontend-kit/ownershipTimelineLabels";
import { localizedDigits } from "./presentationLocale";

export function OwnershipTimelinePanel({ horseId, platform, navigate }: { horseId: number; platform: PlatformClient; navigate: (path: string) => void; }) {
  const { locale } = useI18n();
  const L = (en: string, fa: string) => (locale === "fa" ? fa : en);
  const [data, setData] = useState<HorseOwnershipResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    setLoading(true); setErr(null);
    platform.horses.ownership(horseId, { signal: controller.signal })
      .then((res) => { if (alive) setData(res); })
      .catch((e) => { if (alive && (e as Error)?.name !== "AbortError") setErr((e as Error).message || L("Could not load ownership timeline.", "بارگذاری جدول زمانی مالکیت ناموفق بود.")); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; controller.abort(); };
  }, [horseId, platform]);

  const periods = data?.periods ?? [];
  const coOwners = data?.current_co_owners ?? [];
  const summary = data?.summary;
  const activeCount = summary?.current_count ?? periods.filter((p) => p.is_current ?? !p.end_value).length;
  const formerCount = summary?.former_count ?? periods.filter((p) => !(p.is_current ?? !p.end_value)).length;
  const declaredPct = summary?.declared_current_share_percent ?? 0;

  if (loading) return <section className="panel" aria-busy="true"><p>{L("Loading ownership history…", "در حال بارگذاری تاریخچه مالکیت…")}</p></section>;
  if (err) return <section className="panel" role="status"><p>{err}</p></section>;
  if (periods.length === 0 && coOwners.length === 0) return null;

  return (
    <section className="heritage-ownership-panel h-glass-2" data-h-surface-role="panel" aria-label={L("Ownership timeline", "جدول زمانی مالکیت")}>
      <header className="section-title"><div>
        <span>{L("Title & co-ownership", "مالکیت و سهام")}</span>
        <h3>{L("Ownership Timeline", "جدول زمانی مالکیت")}</h3>
        <p>{periods.length > 0 ? L(`${activeCount} current · ${formerCount} former · recorded title facts (not access permissions).`, `${localizedDigits(activeCount, locale)} مالک فعلی · ${localizedDigits(formerCount, locale)} مالک پیشین · سوابق ثبت‌شده مالکیت (نه مجوز دسترسی).`) : L("Current recorded co-owners. Dated transfer history has not been entered yet.", "مالکان فعلی ثبت‌شده. تاریخچه زمان‌بندی‌شده انتقال‌ها هنوز ثبت نشده است.")}</p>
      </div></header>
      {periods.length > 0 && activeCount > 0 && declaredPct > 0 && (
        <div className="own-share-meter">
          <div className="own-share-meter-track"><div className={`own-share-meter-fill${declaredPct > 100 ? " is-over" : Math.abs(declaredPct - 100) <= 0.01 ? " is-full" : ""}`} style={{ width: `${Math.min(100, Math.max(0, declaredPct))}%` }} /></div>
          <small>{L(`${formatSharePercent(declaredPct, locale)} declared across current owners`, `${formatSharePercent(declaredPct, locale)} سهم ثبت‌شده بین مالکان فعلی`)}</small>
        </div>
      )}
      {periods.length > 0 ? (
        <ol className="own-timeline-list">
          {periods.map((p) => {
            const isCurrent = p.is_current ?? !p.end_value;
            const deltaText = formatShareDelta(p.share_delta_percent, locale);
            const name = locale === "fa" ? (p.owner_name_native || p.owner_name_latin || `#${p.owner_person_id}`) : (p.owner_name_latin || p.owner_name_native || `#${p.owner_person_id}`);
            return (
              <li key={p.id} className={`own-timeline-item${isCurrent ? " is-current" : " is-former"}`}>
                <span className="own-timeline-dot" aria-hidden="true" />
                <div className="own-timeline-body">
                  <div className="own-timeline-top">
                    <button type="button" className="person-link" data-href={`/person/${p.owner_person_id}`} onClick={() => navigate(`/person/${p.owner_person_id}`)}><span dir="auto">{name}</span><small>#{localizedDigits(p.owner_person_id, locale)} ↗</small></button>
                    <span className={`own-badge ${isCurrent ? "is-current" : "is-former"}`}>{isCurrent ? L("Current", "فعلی") : L("Former", "پیشین")}</span>
                    <span className="own-badge is-kind">{transitionLabel(p.transition_type, locale)}</span>
                    {p.share_percent != null && <span className="own-badge is-share">{formatSharePercent(p.share_percent, locale)}</span>}
                    {deltaText && <span className={`own-badge ${(p.share_delta_percent ?? 0) > 0 ? "is-up" : "is-down"}`}>{deltaText}</span>}
                  </div>
                  <div className="own-timeline-dates"><span dir="auto">{formatPeriodRange(p, locale)}</span></div>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <ul className="own-timeline-list">
          {coOwners.map((c) => {
            const name = locale === "fa" ? (c.owner_name_native || c.owner_name_latin || "—") : (c.owner_name_latin || c.owner_name_native || "—");
            return (
              <li key={c.id} className={`own-timeline-item${c.is_current ? " is-current" : " is-former"}`}>
                <span className="own-timeline-dot" aria-hidden="true" />
                <div className="own-timeline-body"><div className="own-timeline-top">
                  {c.person_id ? <button type="button" className="person-link" data-href={`/person/${c.person_id}`} onClick={() => navigate(`/person/${c.person_id}`)}><span dir="auto">{name}</span><small>#{localizedDigits(c.person_id, locale)} ↗</small></button> : <strong dir="auto">{name}</strong>}
                  <span className={`own-badge ${c.is_current ? "is-current" : "is-former"}`}>{c.is_current ? L("Current", "فعلی") : L("Former", "پیشین")}</span>
                  {c.share_percent != null && <span className="own-badge is-share">{formatSharePercent(c.share_percent, locale)}</span>}
                </div></div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
