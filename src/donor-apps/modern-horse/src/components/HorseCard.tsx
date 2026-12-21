import { MapPin, Search, Tag } from 'lucide-react';
import { shownSex, horsePhotoSrc, type Horse, ageText, coatLabel, coatSwatch, sexDisplay } from '../data';
import { primaryTrust } from '../records';
import { useI18n } from '../i18n';
import { useAppearance } from '../appearance';
import { Img, SexDot, TrustBadge } from './ui';

/** One calm card: photo + name, then breed, sex·age·colour, place, and a single trust badge. */
export function HorseCard({ horse, index = 0, via }: { horse: Horse; index?: number; via?: string }) {
  const { tr, tx, n } = useI18n();
  const { style } = useAppearance();
  if (style === 'classic')
    return (
      <a href={`#/horses/${horse.id}`} className="group flex flex-col rounded-sm border border-line bg-surface p-2 transition-colors duration-200 hover:border-od-gold-400 focus-visible:border-od-gold-400 outline-none" style={{ animation: `enter .4s cubic-bezier(.22,1,.36,1) ${Math.min(index, 10) * 28}ms both` }}>
        <div className="relative aspect-[4/3] overflow-hidden border border-line/70 bg-surface-2">
          <Img src={horsePhotoSrc(horse, 560, 420)} placeholder={horse.photo <= 0} alt={tr(horse.name)} pos={horse.pos} className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-[1.03]" />
          {horse.sale && <span className="absolute start-2 top-2 border border-od-gold-300/60 bg-surface/95 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-fg-gold-700">{tx('For sale', 'فروشی')}</span>}
        </div>
        <div className="flex flex-1 flex-col pt-2.5 text-center">
          <div className="font-display text-[17px] font-semibold leading-snug text-fg-navy-900">{tr(horse.name)}</div>
          <div className="mt-1 text-[12px] text-fg-navy-600">{tr(horse.breed)} · {tr(sexDisplay(horse))} · {n(ageText(horse))} {tx('yrs', 'سال')}</div>
          <div className="mt-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-line/60 pt-2 mt-2 text-[11px] text-fg-navy-500">
            {!horse.registryFacts && <TrustBadge level={primaryTrust(horse)} />}
            {horse.regId && <span className="font-mono tabular-nums" dir="ltr">{horse.regId}</span>}
          </div>
          {via && <div className="mt-1 text-[11px] font-semibold text-fg-gold-700">{tx('Matched', 'تطبیق')}: {via}</div>}
        </div>
      </a>
    );
  return (
    <a
      href={`#/horses/${horse.id}`}
      data-tint="registry"
      className="panel group flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-navy-400/50 hover:shadow-sm"
      style={{ animation: `enter .32s cubic-bezier(.16,1,.3,1) ${Math.min(index, 10) * 28}ms both` }}
    >
      <div className="relative aspect-[16/9] overflow-hidden sm:aspect-[4/3]">
        <Img src={horsePhotoSrc(horse, 560, 420)} placeholder={horse.photo <= 0} alt={tr(horse.name)} pos={horse.pos} className="absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
        {horse.sale && <span className="absolute start-2 top-2 inline-flex items-center gap-1 rounded-md bg-gold-600/95 px-1.5 py-0.5 text-[11px] font-semibold text-white"><Tag className="h-2.5 w-2.5" />{tx('For sale', 'فروشی')}</span>}
        <div className="absolute inset-x-3 bottom-2 font-display text-[15.5px] font-semibold leading-snug tracking-tight text-white">{tr(horse.name)}</div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 max-sm:gap-1 max-sm:p-2.5">
        <div className="text-sm font-semibold leading-snug text-fg-navy-900">{tr(horse.breed)}</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-navy-600">
          <SexDot sex={shownSex(horse)} />
          <span>{tr(sexDisplay(horse))} · {n(ageText(horse))} {tx('y', 'س')}</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ background: coatSwatch(horse) }} />{tr(coatLabel(horse))}</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-fg-navy-500"><MapPin className="h-3.5 w-3.5 shrink-0" />{tr(horse.location)}</div>
        {via && <div className="flex items-center gap-1 text-[11px] font-semibold italic text-fg-gold-700"><Search className="h-3 w-3" />{tx('Matched', 'تطبیق')}: {via}</div>}
        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-2.5">
          {!horse.registryFacts && <TrustBadge level={primaryTrust(horse)} />}
          <span className="font-mono text-[11px] tabular-nums text-fg-navy-500" dir="ltr">{horse.regId}</span>
        </div>
      </div>
    </a>
  );
}
