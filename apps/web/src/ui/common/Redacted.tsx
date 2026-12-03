import { splitRedacted } from './format.ts';

/** A redaction bar: keeps the text's length, can't be selected or read by screen readers. */
export function RedactionBar(props: { length: number }) {
  return (
    <span className="redaction" role="img" aria-label="redacted">
      {'█'.repeat(props.length)}
    </span>
  );
}

/** A flat label that may contain ████ runs (card titles, trail chips). */
export function RedactedText(props: { text: string }) {
  return (
    <>
      {splitRedacted(props.text).map((r, i) =>
        r.redacted ? <RedactionBar key={i} length={r.text.length} /> : <span key={i}>{r.text}</span>,
      )}
    </>
  );
}
