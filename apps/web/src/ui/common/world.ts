// World outlines for the accusation map and the reveal map (world-atlas 110m, fetched once).
import type { FeatureCollection, MultiLineString, MultiPolygon, Polygon } from 'geojson';
import { useEffect, useState } from 'react';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import atlasUrl from 'world-atlas/countries-110m.json?url';

export interface World {
  land: FeatureCollection<Polygon | MultiPolygon>;
  borders: MultiLineString;
}

let cache: Promise<World> | null = null;

function loadWorld(): Promise<World> {
  cache ??= fetch(atlasUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`Map failed to load (${r.status})`);
      return r.json() as Promise<Topology<{ land: GeometryCollection; countries: GeometryCollection }>>;
    })
    .then((topo) => ({
      land: feature(topo, topo.objects.land) as unknown as FeatureCollection<Polygon | MultiPolygon>,
      borders: mesh(topo, topo.objects.countries, (a, b) => a !== b),
    }))
    .catch((e: unknown) => {
      cache = null;
      throw e;
    });
  return cache;
}

/** null while loading; `error` set if the outlines couldn't be fetched (the map still works, blank). */
export function useWorld(): { world: World | null; error: string | null } {
  const [world, setWorld] = useState<World | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadWorld().then(
      (w) => live && setWorld(w),
      (e: unknown) => live && setError(e instanceof Error ? e.message : 'Map failed to load'),
    );
    return () => {
      live = false;
    };
  }, []);
  return { world, error };
}
