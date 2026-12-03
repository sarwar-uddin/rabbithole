import { geoEqualEarth, geoPath } from 'd3-geo';
import { motion, useReducedMotion } from 'motion/react';
import { useMemo } from 'react';
import { MapPin } from '../accuse/WorldMap.tsx';
import { useWorld } from '../common/world.ts';

const W = 640;
const H = 340;

/** Static map framed on your pin and the true place, joined by a great-circle line. */
export function RevealMap(props: { guess: { lat: number; lon: number }; truth: { lat: number; lon: number }; label: string }) {
  const { world } = useWorld();
  const reduced = useReducedMotion();
  const { lat: glat, lon: glon } = props.guess;
  const { lat: tlat, lon: tlon } = props.truth;

  const { path, a, b, from, to } = useMemo(() => {
    const g: [number, number] = [glon, glat];
    const tr: [number, number] = [tlon, tlat];
    const proj = geoEqualEarth();
    const worldScale = proj.fitSize([W, H], { type: 'Sphere' }).scale();
    const line = { type: 'LineString' as const, coordinates: [g, tr] };
    proj.fitExtent(
      [
        [70, 60],
        [W - 70, H - 40],
      ],
      line,
    );
    const s = Math.min(worldScale * 7, Math.max(worldScale, proj.scale()));
    proj.scale(s);
    // Centre the line's bounding box (pins stick up ~28px, so nudge down a bit).
    const [[x0, y0], [x1, y1]] = geoPath(proj).bounds(line);
    const [x, y] = proj.translate();
    proj.translate([x + W / 2 - (x0 + x1) / 2, y + H / 2 + 12 - (y0 + y1) / 2]);
    const p = geoPath(proj);
    return { path: p, a: proj(g), b: proj(tr), from: g, to: tr };
  }, [glat, glon, tlat, tlon]);

  const line = path({ type: 'LineString', coordinates: [from, to] }) ?? '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Map: your pin and the true place, ${props.label}`}>
      <rect width={W} height={H} className="map-ocean" />
      <path d={path({ type: 'Sphere' }) ?? ''} className="map-ocean" />
      {world && <path d={path(world.land) ?? ''} className="map-land" />}
      {world && <path d={path(world.borders) ?? ''} className="map-borders" />}
      <motion.path
        d={line}
        fill="none"
        stroke="var(--color-crimson)"
        strokeWidth={2}
        strokeDasharray="0"
        initial={reduced ? false : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1, delay: 0.5, ease: 'easeInOut' }}
      />
      {a && (
        <g transform={`translate(${a[0]} ${a[1]})`}>
          <MapPin />
        </g>
      )}
      {b && (
        <g transform={`translate(${b[0]} ${b[1]})`}>
          <circle r="9" fill="none" stroke="var(--color-brass)" strokeWidth="2" />
          <circle r="3.5" fill="var(--color-brass)" />
        </g>
      )}
    </svg>
  );
}
