import React, { useMemo, useState } from "react";
import type { HorseRecord, PedigreeNode } from "../contracts/platform";

export type PedigreeWheelMode = "circle" | "half";

interface WheelSlice {
  key: string;
  node: PedigreeNode;
  generation: number;
  slot: number;
  slots: number;
}

function collectSlices(root: PedigreeNode, maxDepth: number): WheelSlice[] {
  const out: WheelSlice[] = [];
  const visit = (current: PedigreeNode, generation: number, slot: number, key: string) => {
    if (generation > maxDepth) return;
    if (generation > 0) out.push({ key, node: current, generation, slot, slots: 2 ** generation });
    const parents = current.parents ?? [];
    const father = parents.find((p) => p.relation === "father");
    const mother = parents.find((p) => p.relation === "mother");
    if (father) visit(father, generation + 1, slot * 2, `${key}.f`);
    if (mother) visit(mother, generation + 1, slot * 2 + 1, `${key}.m`);
  };
  visit(root, 0, 0, "root");
  return out;
}

function polarPt(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function sectorPath(cx: number, cy: number, inner: number, outer: number, startDeg: number, endDeg: number): string {
  const a = polarPt(cx, cy, outer, startDeg);
  const b = polarPt(cx, cy, outer, endDeg);
  const c = polarPt(cx, cy, inner, endDeg);
  const d = polarPt(cx, cy, inner, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${outer} ${outer} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} L ${c.x.toFixed(2)} ${c.y.toFixed(2)} A ${inner} ${inner} 0 ${large} 0 ${d.x.toFixed(2)} ${d.y.toFixed(2)} Z`;
}

function displayHorseName(horse: HorseRecord, locale: string): string {
  const nativeFirst = locale === "fa" || locale === "ar";
  const name = nativeFirst ? (horse.name_native || horse.name_latin) : (horse.name_latin || horse.name_native);
  return (name || `#${horse.id}`).trim();
}

/**
 * Shared Circular (360°) & Half-Circle Fan (180°) Pedigree Wheel.
 * Pure SVG, responsive on phones, zero external dependencies, sire=blue / dam=rose.
 */
export function PedigreeWheel({
  root,
  mode = "circle",
  maxGeneration = 5,
  locale = "fa",
  onSelectHorse,
  allowModeToggle = true,
}: {
  root: PedigreeNode;
  mode?: PedigreeWheelMode;
  maxGeneration?: number;
  locale?: string;
  onSelectHorse?: (horse: HorseRecord) => void;
  allowModeToggle?: boolean;
}) {
  const [activeMode, setActiveMode] = useState<PedigreeWheelMode>(mode);
  const effectiveMode = allowModeToggle ? activeMode : mode;
  const isFa = locale === "fa";

  const clampedDepth = Math.min(6, Math.max(1, maxGeneration));
  const slices = useMemo(() => collectSlices(root, clampedDepth), [root, clampedDepth]);
  const actualDepth = useMemo(
    () => Math.min(clampedDepth, Math.max(1, ...slices.map((s) => s.generation))),
    [slices, clampedDepth],
  );

  const isHalf = effectiveMode === "half";
  const R = 460;
  const core = 78;
  const pad = 16;
  const cx = R + pad;
  const cy = isHalf ? R + pad : R + pad;
  const width = (R + pad) * 2;
  const height = isHalf ? R + pad * 2 + 12 : (R + pad) * 2;
  const ring = (R - core) / Math.max(1, actualDepth);

  const startOrigin = isHalf ? 180 : -90;
  const totalSweep = isHalf ? 180 : 360;
  const rootName = displayHorseName(root.horse, locale);

  return (
    <div style={{ display: "grid", gap: 10, width: "100%" }}>
      {allowModeToggle && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <div style={{ display: "inline-flex", gap: 4, padding: 3, borderRadius: 9, border: "1px solid rgba(128,128,128,0.28)", background: "rgba(128,128,128,0.08)" }} role="group">
            <button
              type="button"
              onClick={() => setActiveMode("circle")}
              style={{
                padding: "5px 11px",
                minHeight: 34,
                borderRadius: 7,
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 12,
                background: !isHalf ? "#047857" : "transparent",
                color: !isHalf ? "#ffffff" : "inherit",
              }}
            >
              ◉ {isFa ? "دایره‌ای کامل (۳۶۰°)" : "Full Circle (360°)"}
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("half")}
              style={{
                padding: "5px 11px",
                minHeight: 34,
                borderRadius: 7,
                border: "none",
                cursor: "pointer",
                fontWeight: 700,
                fontSize: 12,
                background: isHalf ? "#4338ca" : "transparent",
                color: isHalf ? "#ffffff" : "inherit",
              }}
            >
              ◠ {isFa ? "نیم‌دایره بادبزنی (۱۸۰°)" : "Half-Circle Fan (180°)"}
            </button>
          </div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 11.5, opacity: 0.85 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <i style={{ width: 9, height: 9, borderRadius: "50%", background: "#3b82f6", display: "inline-block" }} />
              {isFa ? "خط پدری" : "Sire line"}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <i style={{ width: 9, height: 9, borderRadius: "50%", background: "#e11d48", display: "inline-block" }} />
              {isFa ? "خط مادری" : "Dam line"}
            </span>
          </div>
        </div>
      )}

      <div style={{ width: "100%", maxWidth: isHalf ? 880 : 720, margin: "0 auto" }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: "100%", height: "auto", display: "block" }}
          role="img"
          aria-label={`${isHalf ? "Half-circle" : "Circular"} pedigree for ${rootName}`}
        >
          {/* Generation Guide Arcs */}
          {Array.from({ length: actualDepth }, (_, idx) => {
            const r = core + (idx + 1) * ring;
            return isHalf ? (
              <path
                key={`g-${idx}`}
                d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.14"
                strokeDasharray="4 4"
              />
            ) : (
              <circle
                key={`g-${idx}`}
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.14"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* Ancestor Slices */}
          {slices.map((slice) => {
            const span = totalSweep / slice.slots;
            const gap = Math.min(1.2, span * 0.05);
            const a0 = startOrigin + slice.slot * span + gap;
            const a1 = startOrigin + (slice.slot + 1) * span - gap;
            const mid = (a0 + a1) / 2;
            const inner = core + (slice.generation - 1) * ring + 3;
            const outer = core + slice.generation * ring - 2;
            const labelR = (inner + outer) / 2;
            const pos = polarPt(cx, cy, labelR, mid);
            const isSire = slice.node.relation === "father";
            const fill = isSire ? "#3b82f6" : "#e11d48";
            const fillOpacity = Math.max(0.18, 0.36 - (slice.generation - 1) * 0.045);
            const strokeColor = slice.node.repeated ? "#f59e0b" : fill;
            const name = displayHorseName(slice.node.horse, locale);
            const arcPx = ((Math.max(1, a1 - a0) * Math.PI) / 180) * labelR;
            const showLabel = arcPx >= 34;
            const shortName = name.length > 14 ? `${name.slice(0, 12)}…` : name;
            const normalizedMid = ((mid % 360) + 360) % 360;
            const textRot = normalizedMid > 90 && normalizedMid < 270 ? mid + 180 : mid;
            const fontSize = Math.max(9.5, Math.min(13.5, ring * 0.19, arcPx * 0.28));

            return (
              <g
                key={slice.key}
                style={{ cursor: onSelectHorse ? "pointer" : "default" }}
                onClick={() => onSelectHorse?.(slice.node.horse)}
              >
                <title>
                  {`${name} (#${slice.node.horse.id})${slice.node.horse.birth_year ? ` · ${slice.node.horse.birth_year}` : ""}`}
                </title>
                <path
                  d={sectorPath(cx, cy, inner, outer, a0, a1)}
                  fill={fill}
                  fillOpacity={fillOpacity}
                  stroke={strokeColor}
                  strokeOpacity={slice.node.repeated ? 0.95 : 0.55}
                  strokeWidth={slice.node.repeated ? 2.4 : 1.2}
                />
                {showLabel && (
                  <text
                    x={pos.x}
                    y={pos.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    transform={`rotate(${textRot.toFixed(1)}, ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`}
                    fill="currentColor"
                    fontSize={fontSize}
                    fontWeight="700"
                    style={{ pointerEvents: "none" }}
                  >
                    {shortName}
                  </text>
                )}
              </g>
            );
          })}

          {/* Subject Core Medallion */}
          <g style={{ cursor: onSelectHorse ? "pointer" : "default" }} onClick={() => onSelectHorse?.(root.horse)}>
            {isHalf ? (
              <path
                d={`M ${cx - (core - 4)} ${cy} A ${core - 4} ${core - 4} 0 0 1 ${cx + (core - 4)} ${cy} Z`}
                fill="#047857"
                stroke="#fbbf24"
                strokeWidth="3"
              />
            ) : (
              <circle cx={cx} cy={cy} r={core - 6} fill="#047857" stroke="#fbbf24" strokeWidth="3" />
            )}
            <text
              x={cx}
              y={isHalf ? cy - 26 : cy - 5}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#ffffff"
              fontSize="13.5"
              fontWeight="800"
            >
              {rootName.length > 15 ? `${rootName.slice(0, 13)}…` : rootName}
            </text>
            <text
              x={cx}
              y={isHalf ? cy - 9 : cy + 14}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#fde68a"
              fontSize="11"
              fontWeight="700"
            >
              #{root.horse.id}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
