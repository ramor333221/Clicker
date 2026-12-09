const medal = ['#FFC94D', '#CFC7F0', '#FF7A6B'];

export function Leaderboard({
  rows,
  dark = false,
  limit = 5,
}: {
  rows: { rank: number; name: string; score: number }[];
  dark?: boolean;
  limit?: number;
}) {
  if (rows.length === 0) {
    return <p className={dark ? 'text-lilac-soft' : 'text-ink-soft'}>עדיין אין ניקוד</p>;
  }
  return (
    <ol className="flex flex-col gap-2">
      {rows.slice(0, limit).map((r) => (
        <li
          key={`${r.rank}-${r.name}`}
          className={`animate-rise-in flex items-center gap-3 rounded-full px-3 py-2 ${dark ? 'bg-white/8' : 'bg-mist'}`}
        >
          <span
            className="font-display flex h-9 w-9 items-center justify-center rounded-full text-midnight"
            style={{ background: medal[r.rank - 1] ?? '#E4DEFF' }}
          >
            {r.rank}
          </span>
          <span className={`flex-1 truncate ${dark ? 'text-white' : 'text-ink'}`} dir="auto">
            {r.name}
          </span>
          <span className={`font-display ${dark ? 'text-sun' : 'text-violet'}`}>
            {r.score.toLocaleString('he-IL')}
          </span>
        </li>
      ))}
    </ol>
  );
}
