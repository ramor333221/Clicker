import { useScreenText } from '@/lib/screen-text';
import { PlayName } from './PlayName';

const medal = ['#FFC94D', '#CFC7F0', '#FF7A6B'];

export interface LeaderboardRow {
  rank: number;
  name: string;
  score: number;
  participantId?: string;
  hasRecording?: boolean;
}

/**
 * Top callers by score. With `playable`, callers who recorded their name get a ▶ button
 * (host screens only: the projector shows no controls).
 */
export function Leaderboard({
  rows,
  dark = false,
  limit = 5,
  playable = false,
}: {
  rows: LeaderboardRow[];
  dark?: boolean;
  limit?: number;
  playable?: boolean;
}) {
  const t = useScreenText();
  if (rows.length === 0) {
    return <p className={dark ? 'text-lilac-soft' : 'text-ink-soft'}>{t.noScores}</p>;
  }
  return (
    <ol className="flex flex-col gap-2">
      {rows.slice(0, limit).map((r) => (
        <li
          key={r.participantId ?? `${r.rank}-${r.name}`}
          className={`animate-rise-in flex items-center gap-3 rounded-full px-3 py-1 ${dark ? 'bg-white/8' : 'bg-mist'}`}
        >
          <span
            className="font-display my-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-midnight"
            style={{ background: medal[r.rank - 1] ?? '#E4DEFF' }}
          >
            {r.rank}
          </span>
          <span className={`flex-1 truncate ${dark ? 'text-white' : 'text-ink'}`} dir="auto">
            {r.name}
          </span>
          {playable && r.hasRecording && r.participantId && (
            <PlayName participantId={r.participantId} name={r.name} dark={dark} />
          )}
          <span className={`font-display ${dark ? 'text-sun' : 'text-violet'}`}>
            {r.score.toLocaleString('he-IL')}
          </span>
        </li>
      ))}
    </ol>
  );
}
