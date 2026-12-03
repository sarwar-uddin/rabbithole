import { type Case, type CasePool, type LogEntry, computeStats, dailyIndex, randomIndex, todayLocal } from '@rabbithole/core';
import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
} from '@tanstack/react-router';
import { useEffect, useSyncExternalStore } from 'react';
import { usePool } from './data/pool.ts';
import { findDaily, findLatest, loadLog, subscribeLog } from './data/log.ts';
import { useGame } from './game/store.ts';
import { CaseScreen } from './ui/case/CaseScreen.tsx';
import { ErrorScreen, LoadingScreen } from './ui/common/Screen.tsx';
import { HomeScreen } from './ui/home/HomeScreen.tsx';

// localStorage-backed log as a React external store (snapshot cached per change).
let logSnapshot: LogEntry[] = loadLog();
subscribeLog(() => {
  logSnapshot = loadLog();
});
const useLog = () => useSyncExternalStore(subscribeLog, () => logSnapshot);

/** Pick a random case id not played before (falls back to any). */
function randomCaseId(pool: CasePool, log: readonly LogEntry[]): string {
  const played = new Set(log.map((e) => e.state.caseId));
  const exclude = new Set<number>();
  pool.cases.forEach((c, i) => played.has(c.id) && exclude.add(i));
  return pool.cases[randomIndex(pool.cases.length, exclude)]!.id;
}

function WithPool({ children }: { children: (pool: CasePool) => React.ReactNode }) {
  const pool = usePool();
  if (pool.isPending) return <LoadingScreen label="Opening the case files…" />;
  if (pool.isError) return <ErrorScreen message={pool.error.message} onRetry={() => pool.refetch()} />;
  return <>{children(pool.data)}</>;
}

function Home() {
  const navigate = useNavigate();
  const log = useLog();
  const today = todayLocal();
  const daily = log.find((e) => e.state.mode === 'daily' && e.state.date === today);
  return (
    <WithPool>
      {(pool) => (
        <HomeScreen
          stats={computeStats(log, today)}
          log={log}
          dailyDate={today}
          dailyState={!daily ? 'new' : daily.state.phase === 'revealed' ? 'done' : 'in-progress'}
          {...(daily?.state.score ? { dailyScore: daily.state.score.total } : {})}
          onDaily={() => navigate({ to: '/daily' })}
          onOpenCase={() => navigate({ to: '/case/$caseId', params: { caseId: randomCaseId(pool, log) } })}
          onResume={(e) =>
            e.state.mode === 'daily' && e.state.date === today
              ? navigate({ to: '/daily' })
              : navigate({ to: '/case/$caseId', params: { caseId: e.state.caseId } })
          }
        />
      )}
    </WithPool>
  );
}

/** Starts (or resumes) a game in the store, then renders the case screen. */
function Game({ kase, pool, mode, date, resume }: {
  kase: Case;
  pool: CasePool;
  mode: 'daily' | 'open';
  date?: string;
  resume?: LogEntry;
}) {
  const navigate = useNavigate();
  const start = useGame((s) => s.start);
  const current = useGame((s) => s.state);
  // Only re-run when the case changes (pool/resume are snapshots taken at navigation).
  // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
  useEffect(() => {
    start(kase, {
      mode,
      poolVersion: pool.version,
      ...(date ? { date } : {}),
      ...(resume ? { resume: resume.state } : {}),
    });
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [kase.id, mode, date]);
  if (current?.caseId !== kase.id || current.mode !== mode) return <LoadingScreen />;
  return (
    <CaseScreen
      key={kase.id}
      onHome={() => navigate({ to: '/' })}
      onNextCase={() => navigate({ to: '/case/$caseId', params: { caseId: randomCaseId(pool, loadLog()) } })}
    />
  );
}

function Daily() {
  const date = todayLocal();
  return (
    <WithPool>
      {(pool) => {
        const kase = pool.cases[dailyIndex(date, pool.version, pool.cases.length)]!;
        const prev = findDaily(date);
        return (
          <Game
            kase={kase}
            pool={pool}
            mode="daily"
            date={date}
            {...(prev && prev.state.caseId === kase.id ? { resume: prev } : {})}
          />
        );
      }}
    </WithPool>
  );
}

function OpenCase() {
  const { caseId } = caseRoute.useParams();
  return (
    <WithPool>
      {(pool) => {
        const kase = pool.cases.find((c) => c.id === caseId);
        if (!kase) return <ErrorScreen message="That case file doesn't exist." />;
        const prev = findLatest(caseId);
        return <Game kase={kase} pool={pool} mode="open" {...(prev ? { resume: prev } : {})} />;
      }}
    </WithPool>
  );
}

const rootRoute = createRootRoute({ component: () => <Outlet /> });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: Home });
const dailyRoute = createRoute({ getParentRoute: () => rootRoute, path: '/daily', component: Daily });
const caseRoute = createRoute({ getParentRoute: () => rootRoute, path: '/case/$caseId', component: OpenCase });

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, dailyRoute, caseRoute]),
  history: createHashHistory(),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
