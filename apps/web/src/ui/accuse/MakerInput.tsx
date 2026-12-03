import { useId, useMemo, useState } from 'react';
import { useMakerNames } from '../../data/pool.ts';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Free-text maker guess with suggestions from every maker name in the pool. */
export function MakerInput(props: { value: string; onChange(v: string): void }) {
  const names = useMakerNames();
  const id = useId();
  const listId = `${id}-list`;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const matches = useMemo(() => {
    const q = fold(props.value.trim());
    if (q.length < 2) return [];
    const starts: string[] = [];
    const has: string[] = [];
    for (const n of names) {
      const f = fold(n);
      if (f === q) continue;
      if (f.startsWith(q) || f.split(/\s+/).some((w) => w.startsWith(q))) starts.push(n);
      else if (f.includes(q)) has.push(n);
    }
    return [...starts, ...has].slice(0, 6);
  }, [names, props.value]);

  const show = open && matches.length > 0;
  const choose = (n: string) => {
    props.onChange(n);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="text-xs tracking-[0.2em] text-chalk-soft uppercase">
        Who made it? <span className="tracking-normal normal-case">(optional, +1500)</span>
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        placeholder="A name, if you have one"
        value={props.value}
        onChange={(e) => {
          props.onChange(e.currentTarget.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => (a + 1) % matches.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => (a <= 0 ? matches.length - 1 : a - 1));
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault();
            const m = matches[active];
            if (m) choose(m);
          } else if (e.key === 'Escape') {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className="mt-1 w-full rounded-md border border-desk-line bg-desk px-3 py-2 font-type text-chalk placeholder:text-chalk-soft/60"
      />
      {show && (
        <ul
          id={listId}
          role="listbox"
          className="absolute right-0 bottom-full left-0 z-10 mb-1 max-h-56 overflow-y-auto rounded-md border border-desk-line bg-desk-2 py-1 shadow-xl"
        >
          {matches.map((m, i) => (
            <li
              key={m}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => {
                e.preventDefault();
                choose(m);
              }}
              className={`cursor-pointer px-3 py-1.5 font-type text-sm ${i === active ? 'bg-crimson/30 text-chalk' : 'text-chalk-soft hover:bg-desk'}`}
            >
              {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
