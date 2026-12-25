import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Minus, Plus, Sparkles, GitBranch, Orbit, Table2, AlignVerticalJustifyEnd, ListTree, ChevronDown, ChevronRight } from 'lucide-react';
import { COLOUR_HEX, COLOUR_L, horsePhotoSrc, type Colour, type Horse } from '../data';
import { useI18n } from '../i18n';
import { buildPedigree, flatten, layoutTree, positionLabel, repeatedKeys, type LNode, type PNode } from '../genetics';
import { go, useElementSize, useMedia } from '../lib';
import { useLineageVersion } from '../live';
import { Segmented } from './ui';
import { cn } from '../utils/cn';

type View = 'stack' | 'tree' | 'vertical' | 'fan' | 'circle' | 'table';
type Mode = 'line' | 'coat';
interface Props { horse: Horse; depth?: number; compact?: boolean; controls?: boolean; fill?: boolean; meta?: React.ReactNode; dense?: boolean; minNode?: number }

const MALE = '#5984ca';
const FEMALE = '#cf656e';
const sexHex = (n: PNode) => (n.sex === 'U' ? '#84909b' : n.sex === 'M' ? MALE : FEMALE);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** shared hover / selection highlight logic */
function useHighlight(nodes: PNode[], active: number | null) {
  return useMemo(() => {
    const lineage = new Set<number>();
    const same = new Set<number>();
    if (active == null) return { lineage, same, has: false };
    const a = nodes.find((n) => n.id === active);
    if (!a) return { lineage, same, has: false };
    nodes.forEach((n) => {
      if (n.id === a.id || (!a.key.startsWith('U') && !a.isRoot && n.key === a.key)) same.add(n.id);
    });
    same.forEach((id) => {
      let c = id;
      while (c >= 1) { lineage.add(c); c = Math.floor(c / 2); }
    });
    return { lineage, same, has: true };
  }, [nodes, active]);
}

export function Pedigree({ horse, depth: d0 = 4, compact = false, controls = false, fill = false, meta, dense = false, minNode = 90 }: Props) {
  const { rtl, tx, tr, n } = useI18n();
  const wide = useMedia('(min-width:1024px)');
  const isPhoneInit = typeof window !== 'undefined' && (window.innerWidth < 640 || (window.innerWidth < 768 && window.innerHeight > window.innerWidth));
  const userPickedView = useRef(false);
  const [view, setView] = useState<View>(() => (isPhoneInit ? 'stack' : 'tree'));
  const [diagMode, setDiagMode] = useState<'auto' | 'on' | 'off'>('auto');
  const [depthSel, setDepthSel] = useState(() => (isPhoneInit ? Math.min(d0, 3) : d0));
  const [mode, setMode] = useState<Mode>('line');
  const [zoom, setZoom] = useState(1);
  const [hover, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const [wrapRef, cw] = useElementSize<HTMLDivElement>();

  // Auto-switch to vertical if container mounts/resizes to portrait phone width before user picks a view
  useEffect(() => {
    if (compact || userPickedView.current || !cw) return;
    if (cw < 520 && (view === 'tree' || view === 'vertical')) setView('stack');
  }, [cw, compact, view]);

  const maxD = view === 'stack' ? 5 : view === 'vertical' ? 5 : view === 'tree' ? 5 : 7;
  // Hysteresis prevents compact depth from oscillating when a vertical scrollbar toggles container width by ~12–17px.
  const compactDepthRef = useRef<{ horseId: string; depth: number; cw: number }>({ horseId: horse.id, depth: d0, cw: 0 });
  const rawFitDepth = (() => { if (!cw) return d0; let d = d0; while (d > 1 && (cw - 4 - d * 14) / (d + 1) < minNode) d--; return d; })();
  let fitDepth = rawFitDepth;
  if (compact && cw > 0) {
    const prev = compactDepthRef.current;
    if (prev.horseId !== horse.id || prev.cw === 0) {
      compactDepthRef.current = { horseId: horse.id, depth: rawFitDepth, cw };
    } else if (rawFitDepth !== prev.depth) {
      const threshD = Math.max(rawFitDepth, prev.depth);
      const minWForHigher = threshD * 14 + (threshD + 1) * minNode + 4;
      const shouldSwitch = rawFitDepth < prev.depth
        ? cw < minWForHigher - 20
        : cw > minWForHigher + 24;
      if (shouldSwitch) compactDepthRef.current = { horseId: horse.id, depth: rawFitDepth, cw };
    }
    fitDepth = compactDepthRef.current.depth;
  }
  const depth = compact ? fitDepth : Math.min(depthSel, maxD);
  const lineage = useLineageVersion(); // ancestor rows may land after mount
  const root = useMemo(() => buildPedigree(horse, depth), [horse, depth, lineage]);
  const nodes = useMemo(() => flatten(root), [root]);
  const repeats = useMemo(() => repeatedKeys(root), [root]);
  const active = hover ?? sel;
  const hl = useHighlight(nodes, active);
  const byPN = useMemo(() => new Map(nodes.map((x) => [x.id, x])), [nodes]);
  const selNode = active != null ? byPN.get(active) : null;

  useEffect(() => {
    setSel(null);
    setHover(null);
    if (!compact) setReplay((r) => r + 1);
  }, [horse.id, depth, view, compact]);

  const stepMs = compact ? 0 : 120;
  const stateOf = (id: number): 'idle' | 'focus' | 'path' | 'dim' => (!hl.has ? 'idle' : hl.same.has(id) ? 'focus' : hl.lineage.has(id) ? 'path' : 'dim');

  /* ---------- horizontal / vertical tree ---------- */
  const orient = view === 'vertical' ? 'v' : 'h';
  const estLeafW = cw > 0 ? Math.max(0, cw - 20) / Math.pow(2, depth) : 70;
  const isAngled = orient === 'v' && (diagMode === 'on' || (diagMode === 'auto' && estLeafW < 66));
  const dims = useMemo(() => {
    const leaves = Math.pow(2, depth);
    if (compact) {
      const gapX = cw < 480 ? 12 : 16;
      const nodeW = clamp((cw - 4 - depth * gapX) / (depth + 1), Math.max(88, minNode), 174);
      if (cw < 480) return { nodeW, nodeH: 38, gapX, gapY: 5 };
      return dense ? { nodeW, nodeH: 33, gapX, gapY: 4 } : { nodeW, nodeH: 38, gapX, gapY: 5 };
    }
    const aw = Math.max(0, (cw - 20) * zoom);
    if (orient === 'h') {
      const gapX = depth >= 4 ? 16 : 20;
      const gapY = depth >= 5 ? 4 : 5;
      const baseW = (Math.max(0, cw - 20) - depth * gapX) / (depth + 1);
      const minW = cw > 0 && cw < 640 ? 108 : 122;
      const nodeW = clamp(baseW, minW, 184) * zoom;
      const baseH = depth <= 3 ? 42 : depth === 4 ? 36 : 30;
      const nodeH = clamp(Math.round(baseH * zoom), depth >= 5 ? 26 : 30, 54);
      return { nodeW, nodeH, gapX, gapY };
    }
    const gapX = isAngled ? 3 : 5;
    const minVW = isAngled ? 36 : 56;
    const maxVW = isAngled ? 78 : 136;
    const nodeW = clamp((aw + gapX) / leaves - gapX, minVW * Math.max(0.6, Math.min(1, zoom)), maxVW * Math.max(1, zoom));
    const baseVH = isAngled ? (depth >= 4 ? 58 : 54) : (depth >= 4 ? 40 : 44);
    const nodeH = clamp(Math.round(baseVH * Math.max(0.75, Math.min(1.25, zoom))), isAngled ? 48 : 36, isAngled ? 72 : 52);
    const gapY = depth >= 4 ? 14 : 16;
    return { nodeW, nodeH, gapX, gapY };
  }, [cw, zoom, depth, orient, compact, dense, minNode, isAngled]);

  const layout = useMemo(() => layoutTree(root, { ...dims, rtl, orient }), [root, dims, rtl, orient]);
  const ox = compact ? 0 : Math.max(10, (cw - layout.width) / 2);
  const oy = compact ? 0 : 10;

  const treeBox = (
    <div key={compact ? horse.id : replay + horse.id + view} className="relative" style={{ width: compact ? layout.width : Math.max(cw, layout.width + 20), height: compact ? layout.height : layout.height + 20 }}>
      <div className="absolute" style={{ left: ox, top: oy, width: layout.width, height: layout.height }} onMouseLeave={() => setHover(null)}>
        <svg className="absolute inset-0 overflow-visible" width={layout.width} height={layout.height} fill="none">
          {layout.edges.map((e) => {
            const on = hl.has && hl.lineage.has(e.child.node.id) && hl.lineage.has(e.parent.node.id);
            return (
              <path key={e.parent.node.id} d={e.d} pathLength={1} className={compact ? undefined : "draw-path"} strokeLinecap="round"
                style={{ animationDelay: `${(e.parent.node.gen - 1) * stepMs}ms`, stroke: on ? 'var(--color-gold-500)' : sexHex(e.parent.node), strokeWidth: on ? 3.2 : compact ? 1.5 : 2, opacity: on ? 1 : hl.has ? 0.14 : 0.62, transition: 'opacity .3s, stroke-width .3s' }} />
            );
          })}
          {orient === 'v' && layout.nodes.filter((l) => l.node.parents).map((l) => {
            const cx = l.x + dims.nodeW / 2, b = l.y + dims.nodeH, r = Math.min(6, dims.gapY / 4);
            const on = hl.has && hl.lineage.has(l.node.id);
            return <path key={'t' + l.node.id} d={`M${cx} ${b} V${b + dims.gapY / 2 - r}`} pathLength={1} className={compact ? undefined : "draw-path"} strokeLinecap="round" style={{ stroke: on ? 'var(--color-gold-500)' : 'var(--color-od-navy-400)', strokeWidth: on ? 3.2 : 2, opacity: on ? 1 : hl.has ? 0.14 : 0.62, transition: 'opacity .3s, stroke-width .3s', animationDelay: `${l.node.gen * stepMs}ms` }} />;
          })}
        </svg>
        {layout.nodes.map((l) => (
          <NodeCard key={l.node.id} l={l} w={dims.nodeW} h={dims.nodeH} vertical={orient === 'v'} angled={isAngled} compact={compact} mode={mode} horse={horse}
            repeatCount={repeats.get(l.node.key) || 0} state={stateOf(l.node.id)} selected={sel === l.node.id} delay={l.node.gen * stepMs}
            onHover={setHover} onSelect={compact ? (l.node.horseId && !l.node.isRoot ? () => go('/horses/' + l.node.horseId) : undefined) : (id) => setSel((s) => (s === id ? null : id))} />
        ))}
      </div>
    </div>
  );

  const body =
    view === 'stack' && !compact ? <MobileStackTree root={root} depth={depth} mode={mode} horse={horse} repeats={repeats} stateOf={stateOf} hover={setHover} select={(id) => setSel((s) => (s === id ? null : id))} sel={sel} key={replay + horse.id + 'stk'} />
      : (view === 'fan' || view === 'circle') && !compact ? <FanChart span={view === 'circle' ? 'full' : 'half'} root={root} depth={depth} mode={mode} horse={horse} repeats={repeats} stateOf={stateOf} hover={setHover} select={(id) => setSel((s) => (s === id ? null : id))} sel={sel} key={replay + horse.id + view} />
        : view === 'table' && !compact ? <ClassicTable root={root} depth={depth} mode={mode} horse={horse} repeats={repeats} stateOf={stateOf} hover={setHover} select={(id) => setSel((s) => (s === id ? null : id))} sel={sel} key={replay + horse.id + 'tbl'} />
          : treeBox;

  return (
    <div className={cn(!compact && 'panel flex flex-col overflow-hidden', fill && 'lg:min-h-0 lg:flex-1')} data-tint={!compact ? 'breeding' : undefined}>
      {controls && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface-2/60 px-2.5 py-2">
          <Segmented<View> label="View" value={view} onChange={(v) => { userPickedView.current = true; setView(v); }} phase="registry" items={[
            { v: 'stack', l: tx('Outline', 'فهرستی'), icon: <ListTree /> },
            { v: 'tree', l: tx('Tree', 'درخت'), icon: <GitBranch /> },
            { v: 'vertical', l: tx('Vertical', 'عمودی'), icon: <AlignVerticalJustifyEnd /> },
            { v: 'fan', l: tx('Half-Circle', 'نیم‌دایره'), icon: <Orbit /> },
            { v: 'circle', l: tx('Circle 360°', 'دایره‌ای'), icon: <Orbit /> },
            { v: 'table', l: tx('Stud-book', 'جدول'), icon: <Table2 /> },
          ]} />
          <Segmented<string> label="Generations" value={String(depth)} onChange={(v) => setDepthSel(+v)} phase="registry" items={(view === 'vertical' || view === 'stack' ? [2, 3, 4, 5] : [3, 4, 5, 6, 7]).filter((g) => g <= maxD).map((g) => ({ v: String(g), l: n(g) }))} />
          <Segmented<Mode> label="Colour by" value={mode} onChange={setMode} phase="registry" items={[{ v: 'line', l: tx('Sex', 'جنس') }, { v: 'coat', l: tx('Coat', 'رنگ') }]} />
          {meta && <div className="ms-auto hidden items-center gap-5 xl:flex">{meta}</div>}
          <div className={cn('flex items-center gap-0.5', !meta && 'ms-auto')}>
            {view === 'vertical' && (
              <button type="button" onClick={() => setDiagMode(isAngled ? 'off' : 'on')} title={tx('Toggle 45° compact labels', 'نمایش مورب ۴۵ درجه')} aria-pressed={isAngled}
                className={cn('me-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition', isAngled ? 'border-navy-700 bg-navy-900 text-white' : 'border-line bg-surface text-fg-navy-600 hover:bg-surface-2')}>
                45°
              </button>
            )}
            {(view === 'tree' || view === 'vertical') && (
              <>
                <button onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.15).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg text-fg-navy-600 transition hover:bg-navy-900/5" aria-label="Zoom out"><Minus className="h-4 w-4" /></button>
                <span className="w-10 text-center text-xs font-semibold tabular-nums text-fg-navy-500">{n(Math.round(zoom * 100))}%</span>
                <button onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg text-fg-navy-600 transition hover:bg-navy-900/5" aria-label="Zoom in"><Plus className="h-4 w-4" /></button>
              </>
            )}
          </div>
        </div>
      )}

      <div
        ref={wrapRef}
        className={cn('thin-scroll relative w-full', compact ? 'overflow-x-auto' : 'overflow-auto bg-surface-2/60 bg-[radial-gradient(circle_at_1px_1px,rgba(11,27,61,0.07)_1px,transparent_0)] [background-size:20px_20px]', fill && !compact && 'lg:min-h-0 lg:flex-1')}
        style={!compact && !(fill && wide) && (view === 'tree' || view === 'vertical') ? { maxHeight: fill ? '74vh' : 560 } : undefined}
      >
        {body}
      </div>

      {controls && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-h-[34px] border-t border-line bg-surface px-2.5 py-1.5 text-[11px] sm:min-h-[44px] sm:gap-x-5 sm:gap-y-1.5 sm:px-3 sm:py-2 sm:text-xs">
          {selNode && selNode.name ? (
            <>
              <span className="flex items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-full text-sm font-bold text-white" style={{ background: sexHex(selNode) }}>{selNode.sex === 'U' ? '—' : selNode.sex === 'M' ? '♂' : '♀'}</span>
                <span><b className="font-display text-sm text-fg-navy-900">{tr(selNode.name)}</b><span className="ms-2 text-fg-navy-500">{positionLabel(selNode.id, tx)}</span></span>
              </span>
              <Meta k={tx('Foaled', 'متولد')} v={n(String(selNode.year ?? ''))} />
              <Meta k={tx('Colour', 'رنگ')} v={selNode.colour ? tr(COLOUR_L[selNode.colour]) : '—'} dot={selNode.colour ? COLOUR_HEX[selNode.colour] : undefined} />
              <Meta k={tx('Generation', 'نسل')} v={n(selNode.gen)} />
              {repeats.get(selNode.key) ? <span className="inline-flex items-center gap-1.5 rounded-full bg-gold-100 px-2.5 py-1 font-semibold text-fg-gold-700 ring-1 ring-gold-300"><Link2 className="h-3 w-3" />{tx(`Repeated · ${repeats.get(selNode.key)}×`, `نیای تکراری · ${n(repeats.get(selNode.key)!)} بار`)}</span> : null}
            </>
          ) : (
            <span className="hidden items-center gap-1.5 text-fg-navy-500 sm:flex"><Sparkles className="h-3.5 w-3.5 text-fg-gold-500" />{tx('Hover to trace · click for details', 'برای مشاهده جزئیات روی هر نام کلیک کنید')}</span>
          )}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fg-navy-600 sm:ms-auto sm:gap-3.5">
            {mode === 'line' ? (
              <>
                <Leg c={MALE} l={tx('Sire', 'پدر')} />
                <Leg c={FEMALE} l={tx('Dam', 'مادر')} />
              </>
            ) : (
              (['grey', 'bay', 'chestnut', 'black'] as Colour[]).map((c) => <Leg key={c} c={COLOUR_HEX[c]} l={tr(COLOUR_L[c])} />)
            )}
            <span className="flex items-center gap-1.5 font-semibold text-fg-gold-700"><span className="grid h-4 w-4 place-items-center rounded-full bg-gold-500 text-white"><Link2 className="h-2.5 w-2.5" /></span>{tx(`Repeated (${repeats.size})`, `نیای تکراری (${n(repeats.size)})`)}</span>
          </span>
        </div>
      )}
    </div>
  );
}

const Leg = ({ c, l }: { c: string; l: string }) => <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ background: c }} />{l}</span>;
const Meta = ({ k, v, dot }: { k: string; v: string; dot?: string }) => (
  <span className="flex items-center gap-1.5"><span className="text-[11px] font-bold uppercase tracking-wider text-navy-400">{k}</span><span className="flex items-center gap-1 font-semibold text-fg-navy-800">{dot && <span className="h-2.5 w-2.5 rounded-full ring-1 ring-black/10" style={{ background: dot }} />}{v}</span></span>
);

/* =====================================================================
   Node card (tree views)
   ===================================================================== */
interface NodeProps {
  l: LNode; w: number; h: number; vertical: boolean; angled?: boolean; compact: boolean; mode: Mode; horse: Horse; repeatCount: number;
  state: 'idle' | 'focus' | 'path' | 'dim'; selected: boolean; delay: number; onHover: (id: number | null) => void; onSelect?: (id: number) => void;
}

const NodeCard = memo(function NodeCard({ l, w, h, vertical, angled = false, compact, mode, horse, repeatCount, state, selected, delay, onHover, onSelect }: NodeProps) {
  const { tr, tx, n } = useI18n();
  const node = l.node;
  const unknown = !node.name;
  const isRoot = !!node.isRoot;
  const accent = isRoot ? 'var(--color-od-gold-400)' : unknown ? 'var(--color-line)' : mode === 'coat' && node.colour ? COLOUR_HEX[node.colour] : sexHex(node);
  const bg = isRoot ? undefined : unknown ? undefined : mode === 'coat' && node.colour ? `${COLOUR_HEX[node.colour]}26` : node.sex === 'U' ? 'var(--color-surface-2)' : node.sex === 'M' ? 'var(--tint-male)' : 'var(--tint-female)';
  const cardW = vertical && isRoot ? Math.max(w, 132) : w;
  const cardLeft = vertical && isRoot ? l.x + (w - cardW) / 2 : l.x;
  const big = !vertical && h >= 50 && cardW >= 145;
  const showAvatar = !vertical && h >= 30 && cardW >= 112;
  const av = big ? Math.min(h - 14, 34) : isRoot ? Math.min(h - 8, 24) : 18;
  const label = unknown ? '—' : tr(node.name!);
  const avail = cardW - (vertical ? 8 : 12) - 4 - (showAvatar && !unknown ? av + 6 : 0) - (repeatCount > 0 && !isRoot ? 18 : 0);
  const maxFs = vertical ? (isRoot ? 12.5 : 10.5) : node.gen <= 1 ? 12.5 : 11.5;
  const minFs = vertical ? 7.5 : 9;
  const fitName = (wantSub: boolean) => {
    for (let f = maxFs; f >= minFs; f -= 0.5) {
      const cpl = Math.max(1, avail / (f * 0.55));
      const lines = Math.ceil((label.length * 1.05) / cpl);
      const room = Math.floor((h - 6 - (wantSub ? Math.max(8, f - 2) * 1.2 : 0)) / (f * 1.12));
      const longest = Math.max(...label.split(/\s+/).map((x) => x.length));
      if (lines <= Math.max(1, room) && longest * f * 0.58 <= avail) return f;
    }
    return minFs;
  };
  let sub = !angled && (vertical ? h >= 42 : h >= 34) && !unknown && node.year != null && node.colour != null;
  let fs = fitName(sub);
  if (sub && fs <= 8.5 && h < 48) { sub = false; fs = fitName(false); }
  if (sub && !unknown) {
    const subLen = String(node.year).length + 3 + tr(COLOUR_L[node.colour!]).length;
    if (subLen * Math.max(10, fs - 3) * 0.58 > avail) { sub = false; fs = fitName(false); }
  }

  return (
    <button
      type="button"
      onMouseEnter={() => onHover(node.id)}
      onFocus={() => onHover(node.id)}
      onBlur={() => onHover(null)}
      onClick={() => onSelect?.(node.id)}
      className={cn(
        'group absolute overflow-hidden border text-start outline-none transition-all duration-300', vertical ? 'rounded-md' : 'rounded-lg',
        vertical ? 'flex flex-col items-center justify-center px-1 text-center' : 'flex items-center gap-2 px-2',
        isRoot ? 'border-gold-400 bg-gradient-to-br from-navy-700 to-navy-950 text-white shadow-lg shadow-navy-900/30' : unknown ? 'border-dashed border-line bg-surface/40 text-od-navy-300' : 'border-line text-fg-navy-900 shadow-sm hover:shadow-md',
        repeatCount > 0 && !isRoot && 'ring-2 ring-gold-400 ring-offset-1 ring-offset-transparent',
        state === 'focus' && 'z-20 scale-[1.05] !border-gold-400 shadow-xl shadow-gold-500/30',
        state === 'path' && 'z-10 !border-gold-300',
        state === 'dim' && 'opacity-30',
        selected && 'ring-2 ring-gold-500 ring-offset-2',
        onSelect && 'cursor-pointer',
      )}
      style={{
        left: cardLeft, top: l.y, width: cardW, height: h, background: bg,
        [vertical ? 'borderTopWidth' : 'borderInlineStartWidth']: unknown ? undefined : vertical ? 3 : 4,
        [vertical ? 'borderTopColor' : 'borderInlineStartColor']: unknown ? undefined : accent,
        animation: compact ? undefined : `node-in .5s cubic-bezier(0.34,1.56,0.64,1) ${delay}ms both`,
      }}
      title={unknown ? tx('Unknown ancestor', 'نیای نامشخص') : tr(node.name!)}
    >
      {isRoot && showAvatar && <img src={horsePhotoSrc(horse, 120, 120)} alt="" className="shrink-0 rounded-md object-cover ring-1 ring-gold-300/70" style={{ width: av, height: av, objectPosition: horse.pos }} />}
      {!isRoot && !unknown && showAvatar && (
        <span className="grid shrink-0 place-items-center rounded-full font-bold ring-1 ring-black/10" style={{ width: av, height: av, background: node.colour ? COLOUR_HEX[node.colour] : '#ccc', color: node.colour === 'grey' ? '#49525e' : '#ffffffcc', fontSize: av * 0.5 }}>
          {node.sex === 'U' ? '—' : node.sex === 'M' ? '♂' : '♀'}
        </span>
      )}
      <span className={cn('min-w-0 leading-tight', vertical ? 'flex flex-col items-center justify-center text-center' : 'flex-1')} style={angled && !isRoot ? { transform: 'rotate(-45deg)', width: Math.max(cardW, h) * 1.18, flexShrink: 0 } : undefined}>
        <span className="block break-words font-bold leading-[1.12]" style={{ fontSize: angled && !isRoot ? Math.max(7.5, Math.min(9.5, cardW * 0.21)) : fs, display: '-webkit-box', WebkitLineClamp: angled && !isRoot ? 2 : vertical ? 2 : Math.max(1, Math.floor((h - 6 - (sub ? Math.max(8, fs - 2) * 1.2 : 0)) / (fs * 1.12))), WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{label}</span>
        {sub && !unknown && !angled && (
          <span className={cn('block whitespace-nowrap', isRoot ? 'text-od-gold-200' : 'text-fg-navy-500')} style={{ fontSize: Math.max(8.5, fs - 2) }}>
            {n(String(node.year))} · {tr(COLOUR_L[node.colour!])}
          </span>
        )}
        {big && !isRoot && node.gen <= 2 && !unknown && h >= 66 && (
          <span className="mt-0.5 block whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider" style={{ color: accent }}>{positionLabel(node.id, tx)}</span>
        )}
      </span>
      {repeatCount > 0 && !isRoot && <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-gold-500 text-white"><Link2 className="h-2.5 w-2.5" /></span>}
      {compact && null}
    </button>
  );
});


/* =====================================================================
   Mobile-first full-width vertical outline tree (zero sideways scroll)
   ===================================================================== */
function MobileStackTree({ root, depth, mode, horse, repeats, stateOf, hover, select, sel }: AltProps) {
  const { tr, tx, n } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());

  const toggle = (id: number) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderCard = (node: PNode, compactRow = false) => {
    const unknown = !node.name;
    const st = stateOf(node.id);
    const rep = repeats.get(node.key) || 0;
    const accent = mode === 'coat' && node.colour ? COLOUR_HEX[node.colour] : sexHex(node);
    const bg = unknown
      ? 'var(--color-surface)'
      : mode === 'coat' && node.colour
        ? `${COLOUR_HEX[node.colour]}1f`
        : node.sex === 'U'
          ? 'var(--color-surface-2)'
          : node.sex === 'M'
            ? 'var(--tint-male)'
            : 'var(--tint-female)';
    const hasKids = !!node.parents && node.gen < depth;
    const isClosed = collapsed.has(node.id);

    return (
      <div className="flex items-stretch gap-1">
        <button
          type="button"
          onMouseEnter={() => hover(node.id)}
          onClick={() => select(node.id)}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-2.5 text-start transition',
            compactRow ? 'min-h-[42px] py-1.5' : 'min-h-[48px] py-2',
            sel === node.id ? 'border-gold-500 ring-2 ring-gold-300/60' : unknown ? 'border-dashed border-line' : 'border-line',
            st === 'dim' && 'opacity-35',
          )}
          style={{
            background: bg,
            borderInlineStartWidth: 3.5,
            borderInlineStartColor: unknown ? 'var(--color-line)' : accent,
          }}
        >
          <span
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
            style={{ background: unknown ? 'var(--color-od-navy-300)' : accent }}
          >
            {node.sex === 'U' ? '—' : node.sex === 'M' ? '♂' : '♀'}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[12.5px] font-bold text-fg-navy-900">
              {unknown ? tx('Unknown ancestor', 'نیای نامشخص') : tr(node.name!)}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[10.5px] text-fg-navy-500">
              <span className="font-semibold uppercase tracking-wide">{positionLabel(node.id, tx)}</span>
              {!unknown && node.year != null && <span>{n(String(node.year))}</span>}
              {!unknown && node.colour && <span>{tr(COLOUR_L[node.colour])}</span>}
            </span>
          </span>
          {rep > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-gold-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
              <Link2 className="h-2.5 w-2.5" />
              {n(rep)}×
            </span>
          )}
        </button>
        {hasKids && (
          <button
            type="button"
            onClick={() => toggle(node.id)}
            aria-expanded={!isClosed}
            aria-label={isClosed ? tx('Expand lineage', 'باز کردن شجره') : tx('Collapse lineage', 'بستن شجره')}
            className="grid w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-fg-navy-600 transition hover:bg-surface-2"
          >
            {isClosed ? <ChevronRight className="h-4 w-4 rtl:rotate-180" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        )}
      </div>
    );
  };

  const renderBranch = (node: PNode): React.ReactNode => {
    const isClosed = collapsed.has(node.id);
    return (
      <div key={node.id} className="space-y-1.5">
        {renderCard(node, node.gen >= 2)}
        {node.parents && node.gen < depth && !isClosed && (
          <div className="ms-3 space-y-1.5 border-s-2 border-line/80 ps-2.5">
            {renderBranch(node.parents[0])}
            {renderBranch(node.parents[1])}
          </div>
        )}
      </div>
    );
  };

  const parents = root.parents;

  return (
    <div className="space-y-2.5 p-2.5">
      {/* Subject Horse Hero */}
      <div className="flex items-center gap-2.5 rounded-xl border-2 border-od-gold-400 bg-navy-900 px-3 py-2.5 text-white">
        <img
          src={horsePhotoSrc(horse, 96, 96)}
          alt=""
          className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-od-gold-300/70"
          style={{ objectPosition: horse.pos }}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[13.5px] font-bold">{tr(horse.name)}</div>
          <div className="text-[11px] text-od-gold-200">
            {tx('Generation depth', 'عمق شجره')}: {n(depth)} · {tx('Tap any ancestor to inspect', 'برای جزئیات روی هر نیا بزنید')}
          </div>
        </div>
      </div>

      {/* Generation 1 side-by-side (uses full phone width cleanly) */}
      {parents ? (
        <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
          <div className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-fg-blue-600">
              {tx('Sire line (♂)', 'خط پدری (♂)')}
            </div>
            {renderBranch(parents[0])}
          </div>
          <div className="space-y-1.5">
            <div className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-fg-rose-600">
              {tx('Dam line (♀)', 'خط مادری (♀)')}
            </div>
            {renderBranch(parents[1])}
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-fg-navy-500">
          {tx('No parent lineage recorded yet.', 'اطلاعات والدین ثبت نشده است.')}
        </div>
      )}
    </div>
  );
}

/* =====================================================================
   Fan chart
   ===================================================================== */
interface AltProps {
  root: PNode; depth: number; mode: Mode; horse: Horse; repeats: Map<string, number>;
  stateOf: (id: number) => 'idle' | 'focus' | 'path' | 'dim'; hover: (id: number | null) => void; select: (id: number) => void; sel: number | null;
}

function FanChart({ root, depth, mode, horse, repeats, stateOf, hover, select, sel, span = 'half' }: AltProps & { span?: 'half' | 'full' }) {
  const { tr, tx, n } = useI18n();
  const isFull = span === 'full';
  const R = isFull ? 390 : 440, r0 = isFull ? 58 : 66, pad = 8;
  const rw = (R - r0) / depth;
  const W = 2 * R + pad * 2, H = isFull ? 2 * R + pad * 2 : R + pad * 2 + 6;
  const cx = R + pad, cy = R + pad;
  const all = flatten(root);
  const P = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  const startAngle = isFull ? -Math.PI / 2 : Math.PI;
  const totalAngle = isFull ? Math.PI * 2 : Math.PI;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={cn('mx-auto block w-full', isFull ? 'max-h-[540px] max-w-[640px]' : 'max-h-[420px] max-w-[680px]')} preserveAspectRatio="xMidYMid meet" onMouseLeave={() => hover(null)}>
      <defs><clipPath id="fanroot"><circle cx={cx} cy={cy} r={r0 - 6} /></clipPath></defs>
      {all.filter((x) => !x.isRoot).map((x) => {
        const g = x.gen, idx = x.id - Math.pow(2, g), cnt = Math.pow(2, g);
        const a0 = startAngle + (idx / cnt) * totalAngle, a1 = startAngle + ((idx + 1) / cnt) * totalAngle, am = (a0 + a1) / 2;
        const ri = r0 + (g - 1) * rw, ro = ri + rw - 2;
        const unknown = !x.name;
        const fill = unknown ? 'var(--color-surface-2)' : mode === 'coat' && x.colour ? COLOUR_HEX[x.colour] : sexHex(x);
        const op = unknown ? 1 : mode === 'coat' ? 0.9 : 0.18 + (depth - g) * 0.06 + 0.1;
        const st = stateOf(x.id);
        const rep = repeats.get(x.key);
        const rm = (ri + ro) / 2;
        const deg = (am * 180) / Math.PI;
        const arc = rm * (a1 - a0);
        const fs = clamp(Math.min(rw * 0.2, arc * 0.45, 16), 8, 16);
        const horiz = (isFull && arc >= 52) || (!isFull && Math.abs(Math.sin(am)) > 0.65 && arc >= 56);
        const rot = horiz ? 0 : Math.cos(am) < 0 ? deg - 180 : deg;
        const spanW = horiz ? Math.max(rw - 8, arc * 0.72) : rw - 8;
        const maxCh = Math.max(4, Math.floor(spanW / (fs * 0.56)));
        const label = unknown ? '' : tr(x.name!);
        const first = label.split(' ')[0];
        const txt = label.length <= maxCh ? label : first.length <= maxCh ? first : '';
        const dark = mode === 'coat' && (x.colour === 'bay' || x.colour === 'black' || x.colour === 'chestnut');
        return (
          <g key={x.id} onMouseEnter={() => hover(x.id)} onClick={() => select(x.id)} style={{ cursor: 'pointer', animation: `node-in .5s ${g * 130 + idx * 8}ms both`, transformOrigin: `${cx}px ${cy}px`, opacity: st === 'dim' ? 0.3 : 1, transition: 'opacity .3s' }}>
            <path
              d={`M${P(ro, a0)} A${ro} ${ro} 0 0 1 ${P(ro, a1)} L${P(ri, a1)} A${ri} ${ri} 0 0 0 ${P(ri, a0)} Z`}
              fill={fill} fillOpacity={op}
              stroke={st === 'focus' ? 'var(--color-gold-500)' : st === 'path' ? 'var(--color-od-gold-400)' : rep ? 'var(--color-od-gold-400)' : 'var(--color-surface)'} strokeWidth={st === 'focus' ? 3.5 : st === 'path' ? 2.5 : rep ? 2.5 : 1.5}
            />
            {!unknown && (
              <text transform={`translate(${(cx + rm * Math.cos(am)).toFixed(1)} ${(cy + rm * Math.sin(am)).toFixed(1)}) rotate(${rot.toFixed(1)})`} textAnchor="middle" dominantBaseline="central" fontSize={fs} fontWeight={700} fill={dark ? '#fff' : 'var(--ink)'} style={{ pointerEvents: 'none' }}>
                {txt}
              </text>
            )}
            {rep && !unknown && <circle cx={cx + ro * Math.cos(am) * 0.985} cy={cy + ro * Math.sin(am) * 0.985} r={Math.min(7, arc * 0.2)} fill="#a78b61" />}
            <title>{unknown ? tx('Unknown', 'نامشخص') : x.year != null ? `${tr(x.name!)} · ${n(String(x.year))}` : tr(x.name!)}</title>
          </g>
        );
      })}
      <circle cx={cx} cy={cy} r={r0 - 2} fill="var(--color-navy-900)" stroke="var(--color-od-gold-400)" strokeWidth="3" />
      <image href={horsePhotoSrc(horse, 240, 240)} x={cx - r0 + 6} y={cy - r0 + 6} width={(r0 - 6) * 2} height={(r0 - 6) * 2} clipPath="url(#fanroot)" preserveAspectRatio="xMidYMid slice" />
      <text x={cx} y={cy - 12} textAnchor="middle" fontSize="17" fontWeight={700} fill="#fff" stroke="rgba(0,0,0,.6)" strokeWidth="4" paintOrder="stroke">{tr(horse.name)}</text>
      {sel != null && null}
    </svg>
  );
}

/* =====================================================================
   Classic stud-book table
   ===================================================================== */
function ClassicTable({ root, depth, mode, horse, repeats, stateOf, hover, select, sel }: AltProps) {
  const { tr, tx, n } = useI18n();
  const all = flatten(root);
  const byId = new Map(all.map((x) => [x.id, x]));
  const leaves = Math.pow(2, depth);
  const rows: { id: number; span: number }[][] = [];
  for (let r = 0; r < leaves; r++) {
    const cells: { id: number; span: number }[] = [];
    for (let g = 0; g <= depth; g++) {
      const span = Math.pow(2, depth - g);
      if (r % span === 0) cells.push({ id: Math.pow(2, g) + r / span, span });
    }
    rows.push(cells);
  }
  return (
    <table className="h-full w-full min-w-[540px] table-fixed border-separate border-spacing-[3px] p-1" onMouseLeave={() => hover(null)} style={{ minHeight: leaves * 30 }}>
      <thead>
        <tr className="text-[11px] font-bold uppercase tracking-wider text-fg-navy-500">
          <th className="w-[22%] sm:w-[19%] text-start">{tx('Subject', 'اسب')}</th>
          {Array.from({ length: depth }, (_, g) => <th key={g} className="text-start">{g === 0 ? tx('Parents', 'والدین') : g === 1 ? tx('Grandparents', 'نیاکان نسل ۲') : `${tx('Gen', 'نسل')} ${n(g + 1)}`}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, ri) => (
          <tr key={ri}>
            {cells.map(({ id, span }) => {
              const x = byId.get(id)!;
              const st = stateOf(id);
              const unknown = !x.name;
              const accent = x.isRoot ? 'var(--color-od-gold-400)' : unknown ? 'var(--color-line)' : mode === 'coat' && x.colour ? COLOUR_HEX[x.colour] : sexHex(x);
              const bg = x.isRoot ? 'var(--ink)' : unknown ? 'transparent' : mode === 'coat' && x.colour ? `${COLOUR_HEX[x.colour]}30` : x.sex === 'U' ? 'var(--color-surface-2)' : x.sex === 'M' ? 'var(--tint-male)' : 'var(--tint-female)';
              const rep = repeats.get(x.key);
              return (
                <td key={id} rowSpan={span} onMouseEnter={() => hover(id)} onClick={() => select(id)}
                  className={cn('relative cursor-pointer overflow-hidden rounded-md border px-2 align-middle transition-all duration-300', unknown ? 'border-dashed border-line text-od-navy-300' : 'border-line', x.isRoot && 'text-white', st === 'focus' && '!border-gold-400 shadow-lg shadow-gold-500/25', st === 'path' && '!border-gold-300', st === 'dim' && 'opacity-30', sel === id && 'ring-2 ring-gold-500', rep && !x.isRoot && 'ring-2 ring-gold-400')}
                  style={{ background: bg, borderInlineStartWidth: unknown ? 1 : 4, borderInlineStartColor: unknown ? undefined : accent, animation: `enter .5s ${x.gen * 110}ms both` }}>
                  <div className={cn('flex gap-1.5 py-0.5', x.isRoot ? 'flex-col items-start sm:flex-row sm:items-center sm:gap-2' : 'items-center gap-2')}>
                    {x.isRoot && <img src={horsePhotoSrc(horse, 120, 120)} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" style={{ objectPosition: horse.pos }} />}
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className={cn(x.isRoot ? 'line-clamp-2 break-normal font-bold' : 'truncate font-bold', x.gen <= 1 ? 'text-[13px] sm:text-[14px]' : x.gen <= 3 ? 'text-[13px]' : 'text-[11px]')}>{unknown ? tx('Unknown', 'نامشخص') : tr(x.name!)}</div>
                      {!unknown && span >= 2 && x.year != null && x.colour != null && <div className={cn('truncate text-[11px]', x.isRoot ? 'text-od-gold-200' : 'text-fg-navy-500')}>{n(String(x.year))} · {tr(COLOUR_L[x.colour])}</div>}
                    </div>
                    {rep && !x.isRoot && <Link2 className="h-3.5 w-3.5 shrink-0 text-fg-gold-600" />}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}


/* =====================================================================
   MiniPedigree — a compact tree with EQUAL-SIZE nodes that always fills the box it is given.
   Horizontal: the subject on the left, ancestors fanning out to the right.
   Vertical: the subject as the base node, ancestors stacked above it.
   Depth, node size and ONE shared type size are derived from the measured box and from the
   real rendered width of every name (canvas text measurement), so nothing is ever cut off
   or broken mid-word.
   ===================================================================== */
let _cv: CanvasRenderingContext2D | null | undefined;
const canvasCtx = () => { if (_cv === undefined) { try { _cv = document.createElement('canvas').getContext('2d'); } catch { _cv = null; } } return _cv; };
/** lines `text` needs at font-size f inside `inner` px; Infinity when a single word is wider than the box */
function linesFor(text: string, f: number, inner: number, family: string, weight = 600): number {
  const words = text.split(/\s+/).filter(Boolean);
  const c = canvasCtx();
  if (!c) return Math.max(...words.map((w) => w.length)) * f * 0.66 > inner ? Infinity : Math.ceil((text.length * 1.1) / Math.max(1, inner / (f * 0.6)));
  c.font = `${weight} ${f}px ${family}`;
  const sp = c.measureText(' ').width;
  let lines = 1, cur = 0;
  for (const w of words) {
    const ww = c.measureText(w).width;
    if (ww > inner) return Infinity;
    if (!cur) cur = ww; else if (cur + sp + ww <= inner) cur += sp + ww; else { lines++; cur = ww; }
  }
  return lines;
}

function MiniTree({ horse, orient = 'h', maxDepth = 3 }: { horse: Horse; orient?: 'h' | 'v'; maxDepth?: number }) {
  const { tr, tx, n, rtl, lang } = useI18n();
  const [ref, W, H] = useElementSize<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    let on = true;
    const bump = () => on && setFontTick((t) => t + 1);
    document.fonts?.ready.then(bump);
    document.fonts?.addEventListener?.('loadingdone', bump);
    return () => { on = false; document.fonts?.removeEventListener?.('loadingdone', bump); };
  }, []);
  const v = orient === 'v';
  const GX = 12, GY = 4, VGX = 3, VGY = 16, STUB = 14;
  const measured = W > 0 && H > 0;
  const lineage = useLineageVersion(); // ancestor rows may land after mount

  const plan = useMemo(() => {
    if (!measured) return null;
    const family = getComputedStyle(document.body).fontFamily;
    const geom = (d: number) => {
      if (v) {
        const cols = Math.pow(2, d);
        const w = (W - (cols - 1) * VGX) / cols;
        const h = Math.min(60, (H - d * VGY) / (d + 1));
        return { w, h, slot: 0, ok: w >= 54 && h >= 30 };
      }
      const slot = H / Math.pow(2, d);
      const w = (W - STUB - (d - 1) * GX) / d;
      return { w, h: Math.min(42, slot - GY), slot, ok: w >= 68 && slot - GY >= 25 };
    };
    const names = (d: number) => {
      const out = flatten(buildPedigree(horse, d)).filter((x) => !x.isRoot).map((x) => (x.name ? tr(x.name) : '—'));
      if (v) out.push(tr(horse.name));
      return out;
    };
    const size = (labels: string[], g: { w: number; h: number }) => {
      const inner = (g.w - (v ? 9 : 17)) * 0.97;
      const pick = (sub: boolean) => { for (let f = 11; f >= 8; f -= 0.5) if (labels.every((l) => linesFor(l, f, inner, family, v ? 500 : 600) * f * 1.14 + (sub ? f * 1.1 : 0) <= g.h - 6)) return f; return 0; };
      let sub = g.h >= 34, f = pick(sub);
      if (sub && f < 9.5) { sub = false; f = pick(false); }
      return { f, sub };
    };
    for (let d = maxDepth; d >= 1; d--) {
      const g = geom(d);
      if (!g.ok) continue;
      const r = size(names(d), g);
      if (r.f) return { depth: d, g, ...r };
    }
    const g = geom(1);
    return { depth: 1, g, f: 8, sub: false };
  }, [horse, orient, W, H, lang, maxDepth, measured, v, fontTick, lineage]); // eslint-disable-line react-hooks/exhaustive-deps

  const depth = plan?.depth ?? 1;
  const g = plan?.g ?? { w: 80, h: 28, slot: 30 };
  const root = useMemo(() => buildPedigree(horse, depth), [horse, depth, lineage]);
  const nodes = useMemo(() => flatten(root).filter((x) => !x.isRoot), [root]);
  const repeats = useMemo(() => repeatedKeys(root), [root]);

  const used = v ? (depth + 1) * g.h + depth * VGY : 0;
  const oy = v ? Math.max(0, (H - used) / 2) : 0;
  const mirror = (x: number) => (rtl ? W - x - g.w : x);
  const pos = (nd: PNode) => {
    const i = nd.id - Math.pow(2, nd.gen);
    const span = Math.pow(2, depth - nd.gen);
    if (v) {
      const left = i * span * (g.w + VGX), right = (i * span + span - 1) * (g.w + VGX) + g.w;
      return { x: mirror((left + right) / 2 - g.w / 2), y: oy + (depth - nd.gen) * (g.h + VGY) };
    }
    return { x: mirror(STUB + (nd.gen - 1) * (g.w + GX)), y: (i * span + span / 2) * g.slot - g.h / 2 };
  };
  const P0 = new Map(nodes.map((nd) => [nd.id, pos(nd)]));
  const rootBox = v ? { x: W / 2 - g.w / 2, y: oy + depth * (g.h + VGY) } : null;
  const dot = { x: rtl ? W - STUB / 2 : STUB / 2, y: H / 2 };
  const edges = nodes.map((nd) => {
    const p = P0.get(nd.id)!;
    const cid = Math.floor(nd.id / 2);
    let d: string;
    if (v) {
      const c = cid === 1 ? rootBox! : P0.get(cid)!;
      const sx = c.x + g.w / 2, sy = c.y, ex = p.x + g.w / 2, ey = p.y + g.h, my = (sy + ey) / 2;
      d = `M${sx} ${sy} C${sx} ${my} ${ex} ${my} ${ex} ${ey}`;
    } else {
      const c = cid === 1 ? null : P0.get(cid)!;
      const sx = c ? (rtl ? c.x : c.x + g.w) : dot.x, sy = c ? c.y + g.h / 2 : dot.y, ex = rtl ? p.x + g.w : p.x, ey = p.y + g.h / 2, mx = (sx + ex) / 2;
      d = `M${sx} ${sy} C${mx} ${sy} ${mx} ${ey} ${ex} ${ey}`;
    }
    return { id: nd.id, gen: nd.gen, d, color: sexHex(nd) };
  });
  const labels = nodes.map((nd) => (nd.name ? tr(nd.name) : '—'));
  const f = plan?.f ?? 9, sub = plan?.sub ?? false;
  const pad = v ? 'px-[3px]' : 'px-1.5';
  const weight = v ? 'font-medium' : 'font-semibold';

  return (
    <div ref={ref} className={cn('absolute inset-y-0', v ? '-inset-x-1.5' : 'inset-x-0')} onMouseLeave={() => setHot(null)}>
      {measured && plan && (
        <div key={`${horse.id}-${orient}-${depth}`} className="relative h-full w-full">
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width={W} height={H} fill="none" aria-hidden>
            {edges.map((e) => (
              <path key={e.id} d={e.d} pathLength={1} strokeLinecap="round" style={{ stroke: e.color, strokeWidth: hot === e.id ? 2 : 1.4, opacity: hot === null ? 0.55 : hot === e.id ? 0.95 : 0.2, animationDelay: `${(e.gen - 1) * 90}ms`, transition: 'opacity .2s, stroke-width .2s' }} />
            ))}
            {!v && <circle cx={dot.x} cy={dot.y} r="3.2" style={{ fill: 'var(--color-od-gold-400)' }} />}
          </svg>
          {rootBox && (
            <div className={cn('absolute flex flex-col justify-center overflow-hidden rounded-md border-2 text-start leading-[1.12] text-white', pad)} style={{ left: rootBox.x, top: rootBox.y, width: g.w, height: g.h, fontSize: f, background: 'var(--color-navy-800)', borderColor: 'var(--color-od-gold-400)', animation: 'node-in .4s cubic-bezier(.22,1,.36,1) both' }}>
              <span className={cn('block break-words', weight)}>{tr(horse.name)}</span>
              {sub && <span className="block text-od-gold-200" style={{ fontSize: Math.max(8, f - 1.5) }}>{n(horse.birth.slice(0, 4))}</span>}
            </div>
          )}
          {nodes.map((nd, k) => {
            const p = P0.get(nd.id)!;
            const unknown = !nd.name;
            const rep = !unknown && repeats.has(nd.key);
            return (
              <button
                key={nd.id}
                type="button"
                data-mini=""
                title={unknown ? undefined : nd.year != null ? `${labels[k]} · ${nd.year}` : labels[k]}
                disabled={!nd.horseId}
                onMouseEnter={() => setHot(nd.id)}
                onFocus={() => setHot(nd.id)}
                onBlur={() => setHot(null)}
                onClick={() => nd.horseId && go('/horses/' + nd.horseId)}
                className={cn('absolute flex flex-col justify-center overflow-hidden rounded-md border border-line text-start leading-[1.12] outline-none transition-[filter] focus-visible:ring-2 focus-visible:ring-od-gold-300', pad, nd.horseId ? 'cursor-pointer hover:brightness-95' : 'cursor-default', unknown ? 'border-dashed text-fg-navy-400' : v ? 'border-t-[3px] text-fg-navy-900' : 'border-s-[3px] text-fg-navy-900')}
                style={{
                  left: p.x, top: p.y, width: g.w, height: g.h, fontSize: f,
                  background: unknown ? 'transparent' : nd.sex === 'U' ? 'var(--color-surface-2)' : nd.sex === 'M' ? 'var(--tint-male)' : 'var(--tint-female)',
                  [v ? 'borderTopColor' : 'borderInlineStartColor']: unknown ? undefined : sexHex(nd),
                  animation: `node-in .4s cubic-bezier(.22,1,.36,1) ${nd.gen * 80}ms both`,
                }}
              >
                <span className={cn('block break-words', weight)}>{labels[k]}</span>
                {sub && !unknown && nd.year != null && <span className="block text-fg-navy-500" style={{ fontSize: Math.max(8, f - 1.5) }}>{n(String(nd.year))}</span>}
                {rep && <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-od-gold-400" title={tx('Linebred ancestor', 'نیای تکراری (هم‌تباری)')} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}


/* =====================================================================
   StairPedigree — the vertical preview: an outline tree.
   The horse first, then the sire line, then the dam line, each generation stepped in a little.
   Every row is the same size, rows are as tall as the box allows, names sit on one line with the
   birth year on the right, and the connectors are square elbows — the most compact way to show
   three generations in a narrow column while keeping every name readable.
   ===================================================================== */
function StairPedigree({ horse, maxDepth = 3 }: { horse: Horse; maxDepth?: number }) {
  const { tr, tx, n, rtl, lang } = useI18n();
  const [ref, W, H] = useElementSize<HTMLDivElement>();
  const [hot, setHot] = useState<number | null>(null);
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    let on = true;
    const bump = () => on && setFontTick((t) => t + 1);
    document.fonts?.ready.then(bump);
    document.fonts?.addEventListener?.('loadingdone', bump);
    return () => { on = false; document.fonts?.removeEventListener?.('loadingdone', bump); };
  }, []);
  const IND = 14, GAP = 2.5, MAXROW = 36, MINROW = 18;
  const measured = W > 0 && H > 0;
  const lineage = useLineageVersion(); // ancestor rows may land after mount

  const plan = useMemo(() => {
    if (!measured) return null;
    const family = getComputedStyle(document.body).fontFamily;
    for (let d = maxDepth; d >= 1; d--) {
      const rows = Math.pow(2, d + 1) - 1;
      const rowH = Math.min(MAXROW, (H - (rows - 1) * GAP) / rows);
      const w = W - d * IND;
      if (rowH < MINROW || w < 128) continue;
      const labels = flatten(buildPedigree(horse, d)).map((x) => (x.name ? tr(x.name) : '—'));
      for (let f = Math.min(12, Math.floor(rowH * 0.56 * 2) / 2); f >= 9; f -= 0.5) {
        if (labels.every((l) => linesFor(l, f, w - 14 - 34, family) === 1)) return { depth: d, rowH, w, f };
      }
      if (rowH >= 30 && labels.every((l) => linesFor(l, 9.5, w - 14 - 34, family) * 9.5 * 1.15 <= rowH - 4)) return { depth: d, rowH, w, f: 9.5 };
    }
    const w = W - IND;
    return { depth: 1, rowH: Math.min(MAXROW, (H - 2 * GAP) / 3), w, f: 9 };
  }, [horse, W, H, lang, maxDepth, measured, fontTick, lineage]); // eslint-disable-line react-hooks/exhaustive-deps

  const depth = plan?.depth ?? 1;
  const rowH = plan?.rowH ?? 24, w = plan?.w ?? 200, f = plan?.f ?? 10;
  const root = useMemo(() => buildPedigree(horse, depth), [horse, depth, lineage]);
  const order = useMemo(() => { const out: PNode[] = []; const walk = (x: PNode) => { out.push(x); x.parents?.forEach(walk); }; walk(root); return out; }, [root]);
  const repeats = useMemo(() => repeatedKeys(root), [root]);
  const rowOf = new Map(order.map((x, i) => [x.id, i]));
  const X = (gen: number) => (rtl ? W - gen * IND - w : gen * IND);
  const Y = (id: number) => rowOf.get(id)! * (rowH + GAP);
  const chain = new Set<number>();
  for (let c = hot ?? 0; c >= 2; c = Math.floor(c / 2)) chain.add(c);

  const edges = order.filter((x) => !x.isRoot).map((nd) => {
    const pid = Math.floor(nd.id / 2);
    const px0 = X(Math.floor(Math.log2(pid))), pY = Y(pid);
    const tx0 = rtl ? px0 + w - IND / 2 : px0 + IND / 2;
    const cy = Y(nd.id) + rowH / 2;
    const ex = rtl ? X(nd.gen) + w : X(nd.gen);
    const sire = nd.id % 2 === 0;
    const from = sire ? pY + rowH : Y(nd.id - 1) + rowH / 2; // dam continues the trunk from the sire's row
    const r = 4, dir = rtl ? -1 : 1;
    return { id: nd.id, gen: nd.gen, color: sexHex(nd), d: `M${tx0} ${from} V${cy - r} Q${tx0} ${cy} ${tx0 + dir * r} ${cy} H${ex}` };
  });

  return (
    <div ref={ref} className="absolute inset-0" onMouseLeave={() => setHot(null)}>
      {measured && plan && (
        <div key={`${horse.id}-${depth}`} className="relative h-full w-full">
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width={W} height={H} fill="none" aria-hidden>
            {edges.map((e) => (
              <path key={e.id} d={e.d} pathLength={1} strokeLinecap="round" style={{ stroke: e.color, strokeWidth: chain.has(e.id) ? 2 : 1.4, opacity: hot === null ? 0.6 : chain.has(e.id) ? 1 : 0.18, animationDelay: `${(e.gen - 1) * 90}ms`, transition: 'opacity .2s, stroke-width .2s' }} />
            ))}
          </svg>
          {order.map((nd) => {
            const unknown = !nd.name;
            const label = unknown ? '—' : tr(nd.name!);
            const rep = !unknown && repeats.has(nd.key);
            const style: React.CSSProperties = { left: X(nd.gen), top: Y(nd.id), width: w, height: rowH, fontSize: f, animation: `node-in .4s cubic-bezier(.22,1,.36,1) ${nd.gen * 80}ms both` };
            const body = (
              <>
                <span className="min-w-0 flex-1 break-words font-semibold leading-[1.12]">{label}</span>
                {!unknown && nd.year != null && <span className={cn('shrink-0 tabular-nums', nd.isRoot ? 'text-od-gold-200' : 'text-fg-navy-500')} style={{ fontSize: Math.max(8.5, f - 1.5) }}>{n(String(nd.year))}</span>}
                {rep && <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-od-gold-400" title={tx('Linebred ancestor', 'نیای تکراری (هم‌تباری)')} />}
              </>
            );
            if (nd.isRoot)
              return <div key={nd.id} className="absolute flex items-center gap-1.5 overflow-hidden rounded-md border-2 px-2 text-white" style={{ ...style, background: 'var(--color-navy-800)', borderColor: 'var(--color-od-gold-400)' }}>{body}</div>;
            return (
              <button
                key={nd.id}
                type="button"
                data-mini=""
                title={unknown ? undefined : `${label} · ${nd.year}`}
                disabled={!nd.horseId}
                onMouseEnter={() => setHot(nd.id)}
                onFocus={() => setHot(nd.id)}
                onBlur={() => setHot(null)}
                onClick={() => nd.horseId && go('/horses/' + nd.horseId)}
                className={cn('absolute flex items-center gap-1.5 overflow-hidden rounded-md border border-line px-2 text-start outline-none transition-[filter] focus-visible:ring-2 focus-visible:ring-od-gold-300', nd.horseId ? 'cursor-pointer hover:brightness-95' : 'cursor-default', unknown ? 'border-dashed text-fg-navy-400' : 'border-s-[3px] text-fg-navy-900')}
                style={{ ...style, background: unknown ? 'transparent' : nd.sex === 'U' ? 'var(--color-surface-2)' : nd.sex === 'M' ? 'var(--tint-male)' : 'var(--tint-female)', borderInlineStartColor: unknown ? undefined : sexHex(nd) }}
              >
                {body}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Compact pedigree for narrow boxes: a horizontal fan, or a vertical outline */
export function MiniPedigree({ horse, orient = 'h', maxDepth = 3 }: { horse: Horse; orient?: 'h' | 'v'; maxDepth?: number }) {
  return orient === 'v' ? <StairPedigree horse={horse} maxDepth={maxDepth} /> : <MiniTree horse={horse} orient="h" maxDepth={maxDepth} />;
}
