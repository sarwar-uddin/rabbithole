import type { LogEntry, Stats } from '@rabbithole/core';
import type { JSX } from 'react';
import { fmtInt, fmtShortDate } from '../common/format.ts';

export function HomeScreen(props: {
  stats: Stats;
  log: LogEntry[];
  dailyDate: string;
  dailyState: 'new' | 'in-progress' | 'done';
  dailyScore?: number;
  onDaily(): void;
  onOpenCase(): void;
  onResume(entry: LogEntry): void;
}): JSX.Element {
  const { stats } = props;
  const dailyAction = props.dailyState === 'new' ? 'Open the file' : props.dailyState === 'in-progress' ? 'Resume' : 'See result';

  return (
    <div className="desk-bg min-h-dvh">
      <main className="mx-auto max-w-2xl px-4 pt-10 pb-8 sm:pt-16">
        <header>
          <h1 className="font-display text-6xl leading-none font-semibold tracking-tight text-chalk sm:text-7xl">
            Rabbit Hole
          </h1>
          <p className="mt-3 max-w-md text-chalk-soft">
            A close crop of a real museum object. Follow the leads before the clock runs out, then pin where and when it was made.
          </p>
        </header>

        <section aria-labelledby="daily-title" className="mt-8">
          <div className="paper-card paper-plain relative -rotate-[0.6deg] p-5 text-ink">
            <span className="pushpin" aria-hidden="true" />
            <p className="font-type text-xs tracking-[0.25em] text-crimson uppercase">Daily case</p>
            <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="daily-title" className="font-display text-3xl">
                  {fmtShortDate(props.dailyDate)}
                </h2>
                <p className="font-type text-sm text-ink-soft">
                  {props.dailyState === 'new' && 'Same case for everyone today.'}
                  {props.dailyState === 'in-progress' && 'In progress. The clock is waiting.'}
                  {props.dailyState === 'done' &&
                    (props.dailyScore !== undefined ? `Closed · ${fmtInt(props.dailyScore)} pts` : 'Closed')}
                </p>
              </div>
              <button type="button" onClick={props.onDaily} className="btn-crimson px-5 py-2.5">
                {dailyAction}
              </button>
            </div>
          </div>
          <button type="button" onClick={props.onOpenCase} className="btn-ghost mt-4 w-full py-3">
            Open a random case
          </button>
        </section>

        <section aria-label="Your stats" className="mt-8">
          <dl className="grid grid-cols-3 divide-x divide-desk-line rounded-md border border-desk-line bg-desk-2/60 text-center">
            {[
              { k: 'Played', v: stats.played },
              { k: 'Streak', v: stats.dailyStreak },
              { k: 'Best', v: stats.bestScore },
            ].map((s) => (
              <div key={s.k} className="px-2 py-3">
                <dt className="text-[0.65rem] tracking-[0.2em] text-chalk-soft uppercase">{s.k}</dt>
                <dd className="mt-1 font-type text-2xl text-brass tabular-nums">{fmtInt(s.v)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="how-title" className="mt-8">
          <h2 id="how-title" className="font-display text-xl text-chalk">
            How to play
          </h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-chalk-soft marker:font-type marker:text-crimson">
            <li>You get 60 minutes. Every lead you open costs some of them.</li>
            <li>Follow red-underlined words down the rabbit hole. Telling words are blacked out.</li>
            <li>Accuse: pin where it was made on the map and set when on the timeline.</li>
          </ol>
        </section>

        <section aria-labelledby="log-title" className="mt-8">
          <h2 id="log-title" className="font-display text-xl text-chalk">
            Case log
          </h2>
          {props.log.length === 0 ? (
            <p className="mt-2 font-type text-sm text-chalk-soft">No cases yet. The desk is clean.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {props.log.map((e) => (
                <LogRow key={`${e.state.caseId}-${e.state.startedAt}`} entry={e} onResume={props.onResume} />
              ))}
            </ul>
          )}
        </section>

        <footer className="mt-12 border-t border-desk-line pt-4 text-xs text-chalk-soft">
          Objects and images from The Met, Art Institute of Chicago, Cleveland Museum of Art and Wikimedia Commons. Text from
          Wikipedia (CC BY-SA).
        </footer>
      </main>
    </div>
  );
}

function LogRow(props: { entry: LogEntry; onResume(e: LogEntry): void }) {
  const { state, summary } = props.entry;
  const done = state.phase === 'revealed';
  const when = state.mode === 'daily' && state.date ? `Daily · ${fmtShortDate(state.date)}` : 'Open case';
  return (
    <li>
      <button
        type="button"
        onClick={() => props.onResume(props.entry)}
        className="flex w-full items-center gap-3 rounded-md border border-desk-line bg-desk-2/70 p-2 text-left transition-colors hover:border-brass/50"
      >
        <span className="size-14 shrink-0 overflow-hidden rounded-sm bg-desk ring-1 ring-desk-line">
          {done && summary?.image && <img src={summary.image} alt="" loading="lazy" className="h-full w-full object-cover" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-chalk">{done && summary ? summary.title : 'Unsolved case'}</span>
          <span className="block truncate text-xs text-chalk-soft">
            {when}
            {done && summary ? ` · ${summary.placeLabel} · ${summary.dateText}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right font-type text-sm">
          {done && state.score ? (
            <span className="text-brass tabular-nums">{fmtInt(state.score.total)}</span>
          ) : (
            <span className="text-crimson-hi">in progress</span>
          )}
        </span>
      </button>
    </li>
  );
}
