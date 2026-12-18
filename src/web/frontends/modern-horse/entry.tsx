import { modernDestination } from "./handover";
import { useEffect } from "react";
import type { FrontendRuntimeProps } from "../../../frontend-kit";

/**
 * Modern Pedigree — instant zero-wait hand-over entry with pure-code SVG loader.
 */
export default function ModernHorseHandover(_: FrontendRuntimeProps) {
  useEffect(() => {
    window.location.replace(modernDestination(window.location.pathname, window.location.search));
  }, []);
  return (
    <div className="eq-boot-screen" dir="rtl" role="status" aria-live="polite">
      <div className="eq-loader-inline">
        <div className="eq-loader-emblem" aria-hidden="true">
          <svg className="eq-loader-svg" viewBox="0 0 120 120" fill="none">
            <defs>
              <linearGradient id="eqHandoverGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#047857" />
                <stop offset="50%" stopColor="#d97706" />
                <stop offset="100%" stopColor="#4338ca" />
              </linearGradient>
            </defs>
            <g className="eq-ring-outer" stroke="url(#eqHandoverGrad)" strokeWidth="1.4" opacity="0.68">
              <rect x="22" y="22" width="76" height="76" rx="12" />
              <rect x="22" y="22" width="76" height="76" rx="12" transform="rotate(45 60 60)" />
            </g>
            <g className="eq-ring-inner" stroke="#047857" strokeWidth="1.2" strokeDasharray="5 5" opacity="0.68">
              <circle cx="60" cy="60" r="38" />
            </g>
            <g className="eq-orbit-dot">
              <circle cx="60" cy="14" r="3.5" fill="#d97706" />
              <circle cx="60" cy="106" r="3" fill="#047857" />
            </g>
            <g className="eq-horse-core">
              <circle cx="60" cy="60" r="26" fill="rgba(4,120,87,0.10)" stroke="url(#eqHandoverGrad)" strokeWidth="1.6" />
              <path d="M51 74 C52 66, 54 60, 58 55 C55 54, 52 53, 50 51 C53 47, 57 44, 63 43 L66 39 L68 44 C73 46, 75 51, 74 56 C71 57, 68 57, 65 56 C67 61, 69 67, 69 74 Z" fill="url(#eqHandoverGrad)" />
            </g>
          </svg>
        </div>
        <div className="eq-loader-bars" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <div className="eq-loader-title">پلتفرم ملی ثبت و شجره‌نامه اسب ایران</div>
        <div className="eq-loader-sub">در حال ورود به رابط مدرن… · Opening Modern Registry</div>
      </div>
    </div>
  );
}
