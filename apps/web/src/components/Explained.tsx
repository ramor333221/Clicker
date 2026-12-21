import type { Explained } from '@/lib/guide';

/** Buttons with what each one does: its icon and name as on the button, then the explanation. */
export function ExplainedList({ items, wide = false }: { items: Explained[]; wide?: boolean }) {
  return (
    <ul className={`grid grid-cols-1 gap-x-8 ${wide ? 'gap-y-5 md:grid-cols-2' : 'gap-y-3'}`}>
      {items.map(({ Icon, name, what }) => (
        <li key={name} className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-haze text-lg text-violet-deep">
            <Icon />
          </span>
          <span className={`min-w-0 leading-snug ${wide ? '' : 'text-sm'}`}>
            <strong className="block">{name}</strong>
            <span className="text-ink-soft">{what}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
