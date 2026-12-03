// The player's case log in localStorage. One entry per (case, start time).
import type { Case, GameState, LogEntry } from '@rabbithole/core';

const KEY = 'rabbithole.log.v1';
const MAX = 300;

type LogMap = Record<string, LogEntry>;
const keyOf = (s: GameState) => `${s.caseId}|${s.startedAt}`;

function read(): LogMap {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as LogMap;
  } catch {
    return {};
  }
}

let listeners = new Set<() => void>();
export function subscribeLog(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function saveGame(state: GameState, kase: Case): void {
  const log = read();
  const entry: LogEntry = { state };
  if (state.phase === 'revealed') {
    entry.summary = {
      title: kase.answer.title,
      image: kase.image.small,
      placeLabel: kase.answer.place.label,
      dateText: kase.answer.dateText,
    };
  }
  log[keyOf(state)] = entry;
  const entries = Object.entries(log)
    .sort(([, a], [, b]) => b.state.startedAt.localeCompare(a.state.startedAt))
    .slice(0, MAX);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* storage full or disabled: the game still plays */
  }
  for (const fn of listeners) fn();
  listeners = new Set(listeners);
}

/** Newest first. */
export function loadLog(): LogEntry[] {
  return Object.values(read()).sort((a, b) => b.state.startedAt.localeCompare(a.state.startedAt));
}

export function findDaily(date: string): LogEntry | undefined {
  return loadLog().find((e) => e.state.mode === 'daily' && e.state.date === date);
}

export function findLatest(caseId: string): LogEntry | undefined {
  return loadLog().find((e) => e.state.caseId === caseId && e.state.mode === 'open');
}
