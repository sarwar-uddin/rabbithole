import type { CasePool } from '@rabbithole/core';
import { useQuery } from '@tanstack/react-query';

async function fetchPool(): Promise<CasePool> {
  const base = import.meta.env.BASE_URL;
  for (const file of ['data/cases.json', 'data/cases.sample.json']) {
    const res = await fetch(`${base}${file}`);
    if (res.ok && res.headers.get('content-type')?.includes('json')) return (await res.json()) as CasePool;
  }
  throw new Error('The case files are missing.');
}

export function usePool() {
  return useQuery({ queryKey: ['pool'], queryFn: fetchPool });
}

/** Every known maker name in the pool (for the accuse autocomplete), sorted, deduped. */
export function useMakerNames(): string[] {
  const { data } = usePool();
  if (!data) return [];
  const names = new Set<string>();
  for (const c of data.cases) if (c.answer.maker) names.add(c.answer.maker.name);
  return [...names].sort((a, b) => a.localeCompare(b));
}
