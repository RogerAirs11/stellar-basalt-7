import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

/**
 * Engraved, heritage-art inspired navigation iconography.
 * Crafted specifically for 18px–22px sidebar medallion clarity with a
 * disciplined monochrome ivory + antique-brass two-plane intaglio palette.
 */
function Svg({ children, className = 'h-[19px] w-[19px]', ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.45}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

/** خانه · Home — Classical arched courtyard portal / estate gatehouse */
export function HomeEstateIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M3 10.2 12 3.4l9 6.8" />
      <path d="M5.2 9.2V20.5h13.6V9.2" fill="currentColor" fillOpacity="0.08" />
      <path d="M3 20.5h18" strokeWidth={1.6} />
      <path d="M9 20.5v-6.1a3 3 0 0 1 6 0v6.1" fill="var(--sb-brass, #cfa86e)" fillOpacity="0.24" />
      <circle cx="12" cy="8.1" r="1.05" fill="var(--sb-brass, #cfa86e)" stroke="var(--sb-brass, #cfa86e)" strokeWidth={0.9} />
    </Svg>
  );
}

/** داشبورد · Dashboard — Engraved antique astronomer/surveyor compass dial */
export function DashboardCompassIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.07" />
      <circle cx="12" cy="12" r="6.3" strokeWidth={0.85} strokeOpacity={0.55} />
      <path d="M12 3.4v1.4M12 19.2v1.4M3.4 12h1.4M19.2 12h1.4" strokeOpacity={0.7} />
      <polygon
        points="15.3,8.7 13.4,13.4 8.7,15.3 10.6,10.6"
        fill="var(--sb-brass, #cfa86e)"
        fillOpacity="0.34"
        stroke="var(--sb-brass, #cfa86e)"
        strokeWidth={1.25}
      />
      <circle cx="12" cy="12" r="0.95" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** دامنه و نقشه راه · Scope & Roadmap — Archival vellum scroll & charter */
export function RoadmapScrollIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M6.5 4.2h11a2 2 0 0 1 2 2v1.3h-2V18a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-1.2h2V6.2a2 2 0 0 1 2-2Z"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <path d="M5.5 6.2a2 2 0 0 0-2 2v.4h2" />
      <path d="M17.5 17.8a2 2 0 0 0 2-2v-.4h-2" />
      <path d="M8.4 9.1c2.2 0 2.6 2.7 4.8 2.7s2 2.9 2 2.9" stroke="var(--sb-brass, #cfa86e)" strokeWidth={1.45} />
      <circle cx="8.4" cy="9.1" r="1.05" fill="var(--sb-brass, #cfa86e)" stroke="none" />
      <circle cx="15.2" cy="14.7" r="1.05" fill="var(--sb-brass, #cfa86e)" stroke="none" />
    </Svg>
  );
}

/** پلتفرم و قابلیت‌ها · Platform — Monumental classical portico colonnade */
export function PlatformPorticoIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <polygon
        points="12,3.4 3.5,8.2 20.5,8.2"
        fill="var(--sb-brass, #cfa86e)"
        fillOpacity="0.24"
      />
      <path d="M4.5 10.2h15" strokeWidth={1.15} strokeOpacity={0.7} />
      <path d="M6.3 10.2v7.6M10.1 10.2v7.6M13.9 10.2v7.6M17.7 10.2v7.6" />
      <path d="M4 17.8h16M3 20.4h18" strokeWidth={1.55} />
    </Svg>
  );
}

/** ثبت و استعلام · Registry — Hardbound national studbook ledger & wax seal */
export function RegistryBookIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M5.5 3.8h11a2 2 0 0 1 2 2v12.4a2 2 0 0 1-2 2h-11a1.5 1.5 0 0 1-1.5-1.5V5.3a1.5 1.5 0 0 1 1.5-1.5Z"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <path d="M7.2 3.8v16.4" strokeOpacity={0.65} />
      <path d="M9.8 8.1h5.8M9.8 11h4.2" strokeOpacity={0.75} />
      <circle
        cx="13.8"
        cy="15.3"
        r="2.45"
        fill="var(--sb-brass, #cfa86e)"
        fillOpacity="0.34"
        stroke="var(--sb-brass, #cfa86e)"
        strokeWidth={1.3}
      />
      <path d="m12.8 17.5-.5 2.5 1.5-.8 1.5.8-.5-2.5" stroke="var(--sb-brass, #cfa86e)" strokeWidth={1.15} />
    </Svg>
  );
}

/** افراد و سازمان‌ها · People & Orgs — Classical guild medallion & civic figures */
export function FederationGuildIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9.6" cy="8.1" r="2.7" fill="currentColor" fillOpacity="0.12" />
      <path d="M4.2 18.8c0-2.85 2.4-4.7 5.4-4.7s5.4 1.85 5.4 4.7" fill="currentColor" fillOpacity="0.08" />
      <circle cx="16.2" cy="9.2" r="2.05" stroke="var(--sb-brass, #cfa86e)" />
      <path d="M16.2 14.5c2.25.25 4.05 1.75 4.05 4.1" stroke="var(--sb-brass, #cfa86e)" />
      <path d="M3.2 20.4h17.6" strokeOpacity={0.5} strokeWidth={1.1} />
    </Svg>
  );
}

/** پرورش و ژنتیک · Breeding & Genetics — Classical genealogical pedigree tree */
export function PedigreeTreeIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 20.2v-7.5" strokeWidth={1.65} />
      <path d="M7.6 20.2c1.7 0 3.1-.7 4.4-2.1 1.3 1.4 2.7 2.1 4.4 2.1" strokeOpacity={0.75} />
      <path d="M12 13.8 7.6 9.3M12 12.6l4.4-4.3" />
      <circle
        cx="12"
        cy="5.1"
        r="2.1"
        fill="var(--sb-brass, #cfa86e)"
        fillOpacity="0.34"
        stroke="var(--sb-brass, #cfa86e)"
      />
      <circle cx="6.2" cy="8.4" r="1.95" fill="currentColor" fillOpacity="0.14" />
      <circle cx="17.8" cy="8.4" r="1.95" fill="currentColor" fillOpacity="0.14" />
      <path d="M12 7.2v5.5" />
    </Svg>
  );
}

/** مسابقات · Competitions — Classical two-handled championship chalice on stone plinth */
export function TrophyChaliceIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M7.6 4.4h8.8v4.3a4.4 4.4 0 0 1-8.8 0V4.4Z"
        fill="var(--sb-brass, #cfa86e)"
        fillOpacity="0.26"
      />
      <path d="M7.6 5.8H5.1a1.7 1.7 0 0 0-1.7 1.7c0 1.4 1.1 2.6 2.8 2.8h1.5" />
      <path d="M16.4 5.8h2.5a1.7 1.7 0 0 1 1.7 1.7c0 1.4-1.1 2.6-2.8 2.8h-1.5" />
      <path d="M12 13.1v4" strokeWidth={1.6} />
      <path d="M8 20.2h8l-.9-3.1H8.9L8 20.2Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M10.2 7.6h3.6" stroke="var(--sb-brass, #cfa86e)" strokeWidth={1.1} />
    </Svg>
  );
}

/** خدمات و بازار · Services & Market — Antique brass steward scales of trade & veterinary standard */
export function MarketScalesIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 4.2v15.6" strokeWidth={1.55} />
      <path d="M7.8 19.8h8.4" strokeWidth={1.6} />
      <path d="M4.8 7.5h14.4" stroke="var(--sb-brass, #cfa86e)" strokeWidth={1.5} />
      <circle cx="12" cy="4.2" r="1.15" fill="var(--sb-brass, #cfa86e)" stroke="none" />
      <path d="M6.4 7.5 4.2 13h4.4L6.4 7.5Z" strokeOpacity={0.75} />
      <path d="M4 13a2.4 2.4 0 0 0 4.8 0H4Z" fill="var(--sb-brass, #cfa86e)" fillOpacity="0.24" />
      <path d="M17.6 7.5 15.4 13h4.4l-2.2-5.5Z" strokeOpacity={0.75} />
      <path d="M15.2 13a2.4 2.4 0 0 0 4.8 0h-4.8Z" fill="var(--sb-brass, #cfa86e)" fillOpacity="0.24" />
    </Svg>
  );
}

/** اخبار · News — Classical archival broadsheet gazette folio */
export function GazetteNewsIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M4.2 4.5h12.8v14.8a1.5 1.5 0 0 1-1.5 1.5H5.7a1.5 1.5 0 0 1-1.5-1.5V4.5Z"
        fill="currentColor"
        fillOpacity="0.08"
      />
      <path d="M17 8.5h2.8v10.3a2 2 0 0 1-2 2H16.5" strokeOpacity={0.78} />
      <rect x="6.7" y="7.1" width="7.6" height="3.2" rx="0.4" fill="var(--sb-brass, #cfa86e)" fillOpacity="0.28" stroke="var(--sb-brass, #cfa86e)" strokeWidth={1.1} />
      <path d="M6.7 13h7.6M6.7 15.7h7.6M6.7 18.2h4.6" strokeOpacity={0.8} />
    </Svg>
  );
}

/** پنل مدیریت · Administration — Sovereign heraldic escutcheon shield & keyhole ward */
export function AdminEscutcheonIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path
        d="M12 3.3 4.8 6.1v5.6c0 4.7 3.1 7.9 7.2 9.2 4.1-1.3 7.2-4.5 7.2-9.2V6.1L12 3.3Z"
        fill="currentColor"
        fillOpacity="0.09"
      />
      <path
        d="M12 5.4 6.8 7.4v4.1c0 3.3 2.1 5.7 5.2 6.8 3.1-1.1 5.2-3.5 5.2-6.8V7.4L12 5.4Z"
        stroke="var(--sb-brass, #cfa86e)"
        strokeWidth={0.95}
        strokeOpacity={0.75}
      />
      <circle cx="12" cy="10.4" r="1.45" fill="var(--sb-brass, #cfa86e)" stroke="none" />
      <path d="M11.3 11.4 10.9 14.6h2.2l-.4-3.2" fill="var(--sb-brass, #cfa86e)" stroke="none" />
    </Svg>
  );
}

/** استودیو مدیریت · Admin Studio Signet */
export function AdminStudioSealIcon(props: IconProps) {
  return (
    <Svg {...props} className={props.className ?? 'h-4 w-4'}>
      <circle cx="12" cy="12" r="8" stroke="var(--sb-brass, #cfa86e)" fill="var(--sb-brass, #cfa86e)" fillOpacity="0.16" />
      <path d="m12 6.5 1.8 3.7 3.7 1.8-3.7 1.8-1.8 3.7-1.8-3.7L6.5 12l3.7-1.8L12 6.5Z" strokeWidth={1.2} />
    </Svg>
  );
}
