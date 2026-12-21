import { PART_THEMES, type PartTheme } from '@klikerim/contracts';

/** How each part theme looks: a colour, a deeper shade for the 3D edge, a dark
 * one for text on white, an emblem and its name. */
export const PART_LOOK: Record<
  PartTheme,
  { name: string; color: string; deep: string; text: string; ink: string; emblem: string }
> = {
  violet: {
    name: 'סגול',
    color: '#8B6CFF',
    deep: '#4B32B8',
    text: '#4B32B8',
    ink: '#FFFFFF',
    emblem: '★',
  },
  sun: {
    name: 'שמש',
    color: '#FFC94D',
    deep: '#C9962A',
    text: '#7A5200',
    ink: '#160F33',
    emblem: '☀',
  },
  mint: {
    name: 'מנטה',
    color: '#3DDBB0',
    deep: '#1FA88A',
    text: '#0A5C4B',
    ink: '#160F33',
    emblem: '❖',
  },
  coral: {
    name: 'אלמוג',
    color: '#FF7A6B',
    deep: '#C8483A',
    text: '#A02E21',
    ink: '#160F33',
    emblem: '♦',
  },
  sky: {
    name: 'שמיים',
    color: '#6CC8FF',
    deep: '#2E8CC4',
    text: '#1A5C86',
    ink: '#160F33',
    emblem: '◆',
  },
  rose: {
    name: 'ורד',
    color: '#FF8FC7',
    deep: '#C9558F',
    text: '#96275F',
    ink: '#160F33',
    emblem: '❀',
  },
};

export { PART_THEMES };

/** A theme name from the server, falling back to violet for anything unknown. */
export function partLook(theme: string | undefined | null) {
  return PART_LOOK[(theme as PartTheme) in PART_LOOK ? (theme as PartTheme) : 'violet'];
}

/** A thin labelled divider in question lists (editor, game order, live control). */
export function PartRow({
  title,
  theme,
  number,
}: {
  title: string;
  theme: string;
  number?: number;
}) {
  const look = partLook(theme);
  return (
    <div className="flex min-w-0 items-center gap-2 px-1 pt-2 pb-0.5">
      <span
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs"
        style={{ background: look.color, color: look.ink, boxShadow: `0 2px 0 ${look.deep}` }}
        aria-hidden="true"
      >
        {look.emblem}
      </span>
      <span
        className="min-w-0 truncate text-sm font-bold"
        style={{ color: look.text }}
        dir="auto"
        title={title}
      >
        {number ? `חלק ${number} · ` : ''}
        {title}
      </span>
      <span className="h-0.5 flex-1 rounded-full" style={{ background: look.color }} />
    </div>
  );
}
