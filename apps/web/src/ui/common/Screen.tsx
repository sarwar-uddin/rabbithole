import { IconReset } from './icons.tsx';

export function LoadingScreen(props: { label?: string }) {
  return (
    <div className="desk-bg flex h-full min-h-dvh items-center justify-center p-6" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <div className="spinner-pin" aria-hidden="true" />
        <p className="font-type text-chalk-soft tracking-wide">
          {props.label ?? 'Pulling the file'}
          <span className="type-caret" aria-hidden="true" />
        </p>
      </div>
    </div>
  );
}

export function ErrorScreen(props: { message: string; onRetry?(): void }) {
  return (
    <div className="desk-bg flex h-full min-h-dvh items-center justify-center p-6">
      <div className="paper-card max-w-sm -rotate-1 p-6 text-ink" role="alert">
        <p className="font-type text-xs tracking-[0.2em] text-crimson uppercase">Case stalled</p>
        <p className="font-type mt-3 leading-relaxed">{props.message}</p>
        {props.onRetry && (
          <button type="button" onClick={props.onRetry} className="btn-crimson mt-5">
            <IconReset size={16} />
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
