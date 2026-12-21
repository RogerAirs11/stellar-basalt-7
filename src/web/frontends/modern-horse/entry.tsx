import { modernDestination } from "./handover";
import { useEffect } from "react";
import type { FrontendRuntimeProps } from "../../../frontend-kit";

/**
 * Modern Pedigree — restrained institutional hand-over screen.
 */
export default function ModernHorseHandover(_: FrontendRuntimeProps) {
  useEffect(() => {
    window.location.replace(modernDestination(window.location.pathname, window.location.search));
  }, []);
  return (
    <div className="eq-boot-screen" dir="rtl" role="status" aria-live="polite">
      <div className="eq-loader-inline">
        <div className="eq-loader-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="square" strokeLinejoin="miter">
            <path d="M4 19h16" />
            <path d="M6 19V8l6-3 6 3v11" />
            <path d="M10 19v-5h4v5" />
            <path d="M9 10h6" />
          </svg>
        </div>
        <div className="eq-loader-title">پلتفرم ملی ثبت و شجره‌نامه اسب ایران</div>
        <div className="eq-loader-track" aria-hidden="true" />
        <div className="eq-loader-sub">در حال انتقال به سامانه… · Opening registry</div>
      </div>
    </div>
  );
}
