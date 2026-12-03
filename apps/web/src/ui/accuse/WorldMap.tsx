import { geoEqualEarth, geoGraticule10, geoPath } from 'd3-geo';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { IconMinus, IconPlus, IconReset } from '../common/icons.tsx';
import { useWorld } from '../common/world.ts';

export const MAP_W = 960;
const SPHERE = { type: 'Sphere' } as const;
const projection = geoEqualEarth().fitWidth(MAP_W - 8, SPHERE);
projection.translate([projection.translate()[0] + 4, projection.translate()[1] + 4]);
const path = geoPath(projection);
export const MAP_H = Math.ceil(path.bounds(SPHERE)[1][1] + 4);
const MIN_K = 1;
const MAX_K = 14;

interface T {
  k: number;
  x: number;
  y: number;
}
const clampT = (t: T): T => {
  const k = Math.min(MAX_K, Math.max(MIN_K, t.k));
  return {
    k,
    x: Math.min(0, Math.max(MAP_W - MAP_W * k, t.x)),
    y: Math.min(0, Math.max(MAP_H - MAP_H * k, t.y)),
  };
};
/** Zoom to `k` keeping screen point p fixed. */
const zoomAt = (t: T, k: number, p: { x: number; y: number }): T => {
  const cx = (p.x - t.x) / t.k;
  const cy = (p.y - t.y) / t.k;
  return clampT({ k, x: p.x - cx * k, y: p.y - cy * k });
};

function svgPoint(svg: SVGSVGElement | null, clientX: number, clientY: number) {
  const m = svg?.getScreenCTM();
  if (!svg || !m) return { x: 0, y: 0 };
  const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
  return { x: p.x, y: p.y };
}

/** The lon/lat at the middle of the current view. */
function viewCenter(t: T): Pin {
  const c: [number, number] = [(MAP_W / 2 - t.x) / t.k, (MAP_H / 2 - t.y) / t.k];
  const inv = projection.invert?.(c);
  return inv ? { lon: inv[0], lat: inv[1] } : { lon: 0, lat: 0 };
}

export interface Pin {
  lat: number;
  lon: number;
}

/** Paper world map: tap/click to drop a pin; drag to pan; wheel/pinch/buttons to zoom. */
export function WorldMap(props: { pin: Pin | null; onPin(p: Pin): void; className?: string }) {
  const { world } = useWorld();
  const svgRef = useRef<SVGSVGElement>(null);
  const [t, setT] = useState<T>({ k: 1, x: 0, y: 0 });
  const tRef = useRef(t);
  useLayoutEffect(() => {
    tRef.current = t;
  }, [t]);
  // Screen pixels per viewBox unit, so the pin keeps a constant on-screen size.
  const [px, setPx] = useState(1);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const ro = new ResizeObserver(() => setPx(svg.clientWidth / MAP_W || 1));
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ moved: boolean; start: { x: number; y: number }; t0: T; pinch?: { d0: number; mid0: { x: number; y: number } } } | null>(null);

  const paths = useMemo(
    () => ({
      sphere: path(SPHERE) ?? '',
      grat: path(geoGraticule10()) ?? '',
      land: world ? (path(world.land) ?? '') : '',
      borders: world ? (path(world.borders) ?? '') : '',
    }),
    [world],
  );

  const toSvg = (clientX: number, clientY: number) => svgPoint(svgRef.current, clientX, clientY);

  const dropAt = (p: { x: number; y: number }) => {
    const cur = tRef.current;
    const c: [number, number] = [(p.x - cur.x) / cur.k, (p.y - cur.y) / cur.k];
    const inv = projection.invert?.(c);
    if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return;
    const back = projection(inv);
    if (!back || Math.hypot(back[0] - c[0], back[1] - c[1]) > 1) return; // off the globe
    props.onPin({ lon: inv[0], lat: inv[1] });
  };

  // Wheel zoom needs a non-passive listener.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = svgPoint(svg, e.clientX, e.clientY);
      setT((cur) => zoomAt(cur, cur.k * Math.exp(-e.deltaY * 0.0022), p));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toSvg(e.clientX, e.clientY);
    pts.current.set(e.pointerId, p);
    const all = [...pts.current.values()];
    if (all.length === 1) gesture.current = { moved: false, start: p, t0: tRef.current };
    else if (all.length === 2) {
      const [a, b] = all as [{ x: number; y: number }, { x: number; y: number }];
      gesture.current = {
        moved: true,
        start: p,
        t0: tRef.current,
        pinch: { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } },
      };
    }
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!pts.current.has(e.pointerId) || !gesture.current) return;
    const p = toSvg(e.clientX, e.clientY);
    pts.current.set(e.pointerId, p);
    const g = gesture.current;
    const all = [...pts.current.values()];
    if (all.length >= 2 && g.pinch) {
      const [a, b] = all as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const k = Math.min(MAX_K, Math.max(MIN_K, (g.t0.k * d) / g.pinch.d0));
      const cx = (g.pinch.mid0.x - g.t0.x) / g.t0.k;
      const cy = (g.pinch.mid0.y - g.t0.y) / g.t0.k;
      setT(clampT({ k, x: mid.x - cx * k, y: mid.y - cy * k }));
    } else if (all.length === 1) {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      // Threshold in screen pixels, converted from viewBox units.
      const scale = (svgRef.current?.getScreenCTM()?.a ?? 1) || 1;
      if (!g.moved && Math.hypot(dx, dy) * scale > 6) g.moved = true;
      if (g.moved) setT(clampT({ k: g.t0.k, x: g.t0.x + dx, y: g.t0.y + dy }));
    }
  };
  const onUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!pts.current.has(e.pointerId)) return;
    const g = gesture.current;
    const single = pts.current.size === 1;
    pts.current.delete(e.pointerId);
    if (single && g && !g.moved && e.type === 'pointerup') dropAt(toSvg(e.clientX, e.clientY));
    const rest = [...pts.current.values()];
    gesture.current = rest[0] ? { moved: true, start: rest[0], t0: tRef.current } : null;
  };

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 10 : 2;
    const pin = props.pin;
    const move = (dLat: number, dLon: number) => {
      const p = pin ?? viewCenter(t);
      let lon = p.lon + dLon;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      props.onPin({ lat: Math.max(-89, Math.min(89, p.lat + dLat)), lon });
    };
    const keys: Record<string, () => void> = {
      Enter: () => props.onPin(pin ?? viewCenter(t)),
      ' ': () => props.onPin(pin ?? viewCenter(t)),
      ArrowUp: () => move(step, 0),
      ArrowDown: () => move(-step, 0),
      ArrowLeft: () => move(0, -step),
      ArrowRight: () => move(0, step),
      '+': () => setT((c) => zoomAt(c, c.k * 1.5, { x: MAP_W / 2, y: MAP_H / 2 })),
      '=': () => setT((c) => zoomAt(c, c.k * 1.5, { x: MAP_W / 2, y: MAP_H / 2 })),
      '-': () => setT((c) => zoomAt(c, c.k / 1.5, { x: MAP_W / 2, y: MAP_H / 2 })),
    };
    const f = keys[e.key];
    if (f) {
      e.preventDefault();
      f();
    }
  };

  const pinXY = props.pin ? projection([props.pin.lon, props.pin.lat]) : null;
  const zoomBy = (f: number) => setT((c) => zoomAt(c, c.k * f, { x: MAP_W / 2, y: MAP_H / 2 }));

  return (
    <div className={`relative ${props.className ?? ''}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${MAP_W} ${MAP_H}`}
        className="block h-full w-full cursor-crosshair touch-none select-none"
        role="application"
        tabIndex={0}
        aria-label="World map. Click or tap to drop your pin. With the keyboard, press Enter to drop a pin and the arrow keys to move it (Shift for bigger steps)."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onKeyDown={onKey}
      >
        <g transform={`translate(${t.x} ${t.y}) scale(${t.k})`}>
          <path d={paths.sphere} className="map-ocean" />
          <path d={paths.grat} className="map-graticule" vectorEffect="non-scaling-stroke" />
          <path d={paths.land} className="map-land" vectorEffect="non-scaling-stroke" />
          <path d={paths.borders} className="map-borders" vectorEffect="non-scaling-stroke" />
          <path d={paths.sphere} className="map-edge" vectorEffect="non-scaling-stroke" />
          {pinXY && (
            <g transform={`translate(${pinXY[0]} ${pinXY[1]}) scale(${1 / (t.k * Math.min(1, Math.max(0.45, px)))})`}>
              <MapPin />
            </g>
          )}
        </g>
      </svg>
      <div className="absolute right-2 bottom-2 flex flex-col gap-1">
        <button type="button" className="map-btn" onClick={() => zoomBy(1.6)} aria-label="Zoom in">
          <IconPlus size={16} />
        </button>
        <button type="button" className="map-btn" onClick={() => zoomBy(1 / 1.6)} aria-label="Zoom out">
          <IconMinus size={16} />
        </button>
        <button type="button" className="map-btn" onClick={() => setT({ k: 1, x: 0, y: 0 })} aria-label="Reset map view">
          <IconReset size={16} />
        </button>
      </div>
    </div>
  );
}

/** A crimson push-pin whose point sits at (0,0). */
export function MapPin(props: { color?: string; label?: string }) {
  const c = props.color ?? 'var(--color-crimson)';
  return (
    <g pointerEvents="none" aria-label={props.label}>
      <ellipse cx="2" cy="1" rx="5" ry="2" fill="rgba(0,0,0,.35)" />
      <line x1="0" y1="0" x2="0" y2="-16" stroke="#3a332d" strokeWidth="1.6" />
      <circle cx="0" cy="-20" r="7" fill={c} stroke="rgba(0,0,0,.45)" strokeWidth="1" />
      <circle cx="-2.2" cy="-22.2" r="2" fill="rgba(255,255,255,.5)" />
    </g>
  );
}
