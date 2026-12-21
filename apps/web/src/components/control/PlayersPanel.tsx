'use client';

import { useState, type ReactNode, type SVGProps } from 'react';
import { AddPlayerButton } from '@/components/AddPlayer';
import {
  CheckIcon,
  ClockIcon,
  SearchIcon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from '@/components/Icons';
import { Leaderboard } from '@/components/Leaderboard';
import { PlayName } from '@/components/PlayName';
import { Card } from '@/components/ui';
import { api } from '@/lib/api';
import type { GameSnapshot } from '@/lib/types';

/** The "+ add a player" button beside a list of players. */
export const addPlayer =
  'min-h-11 shrink-0 rounded-full border-2 border-mint bg-white px-4 text-sm font-medium transition hover:bg-mint/20';

/** The icon buttons over the list, all of one size. */
const tile =
  'flex min-h-12 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-xs leading-tight transition';

type Tab = 'leaders' | 'players';
type Player = NonNullable<GameSnapshot['players']>[number];
type Show = 'all' | 'right' | 'wrong' | 'answered' | 'waiting';

/**
 * Beside the game: the leaders, and everyone on the line with whether they answered the current
 * question (and got it right), and their name to change in place. Both scroll inside their box.
 */
export function PlayersPanel({
  gameId,
  quiz,
  live,
  graded,
  leaderboard,
  players,
}: {
  gameId: string;
  quiz: boolean;
  live: boolean;
  /** The current question has a right answer. */
  graded: boolean;
  leaderboard: GameSnapshot['leaderboard'];
  players: Player[];
}) {
  const [picked, setPicked] = useState<Tab>(quiz ? 'leaders' : 'players');
  const [filter, setFilter] = useState('');
  const [searching, setSearching] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const tabs: { id: Tab; label: string }[] = [
    ...(quiz ? [{ id: 'leaders' as const, label: 'מובילים' }] : []),
    ...(live ? [{ id: 'players' as const, label: `שחקנים על הקו (${players.length})` }] : []),
  ];
  if (tabs.length === 0) return null;
  const tab = tabs.some((x) => x.id === picked) ? picked : tabs[0]!.id;

  const count = (fn: (p: Player) => boolean) => players.filter(fn).length;
  const tests: Record<Show, (p: Player) => boolean> = {
    all: () => true,
    right: (p) => p.correct === true,
    wrong: (p) => p.correct === false,
    answered: (p) => p.answered === true,
    waiting: (p) => !p.answered,
  };
  const chips: { id: Show; label: string; Icon: (p: SVGProps<SVGSVGElement>) => ReactNode }[] = [
    { id: 'all', label: 'כולם', Icon: UsersIcon },
    ...(graded
      ? [
          { id: 'right' as const, label: 'צדקו', Icon: CheckIcon },
          { id: 'wrong' as const, label: 'טעו', Icon: XIcon },
        ]
      : [{ id: 'answered' as const, label: 'ענו', Icon: CheckIcon }]),
    { id: 'waiting', label: 'טרם ענו', Icon: ClockIcon },
  ];
  const current = chips.some((c) => c.id === show) ? show : 'all';
  const f = filter.trim();
  const shown = players
    .filter(tests[current])
    .filter((p) => !f || p.name.includes(f) || p.name.replace(/\D/g, '').includes(f));

  return (
    <Card className="flex min-h-40 flex-1 flex-col !p-4">
      <div
        role="group"
        aria-label="מה להציג"
        className="mb-3 flex shrink-0 gap-1 rounded-full bg-mist p-1"
      >
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={tab === x.id}
            onClick={() => setPicked(x.id)}
            className={`min-h-11 flex-1 rounded-full px-3 py-1.5 text-sm transition ${tab === x.id ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab === 'leaders' ? (
        <div
          tabIndex={0}
          role="region"
          aria-label="מובילים"
          className="min-h-0 flex-1 overflow-y-auto pe-1"
        >
          <Leaderboard rows={leaderboard} limit={10} playable />
        </div>
      ) : (
        <>
          <div className="mb-3 flex shrink-0 gap-1">
            <div role="group" aria-label="אילו שחקנים להציג" className="flex flex-[4] gap-1">
              {chips.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={current === id}
                  onClick={() => setShow(id)}
                  className={`${tile} ${current === id ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
                >
                  <span className="flex items-center gap-1 text-sm font-bold">
                    <Icon className="text-base" /> {count(tests[id])}
                  </span>
                  {label}
                </button>
              ))}
            </div>
            {players.length > 6 && (
              <button
                type="button"
                aria-expanded={searching}
                onClick={() => {
                  setSearching(!searching);
                  setFilter('');
                }}
                className={`${tile} text-violet hover:bg-mist-2 ${searching ? 'bg-haze' : ''}`}
              >
                <SearchIcon className="text-lg" /> חיפוש
              </button>
            )}
            <AddPlayerButton
              gameId={gameId}
              className={`${tile} text-violet hover:bg-mist-2`}
              label={
                <>
                  <UserPlusIcon className="text-lg" /> הוספה
                </>
              }
            />
          </div>
          {searching && (
            <input
              type="search"
              autoFocus
              placeholder="שם או מספר"
              aria-label="חיפוש שחקן"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="mb-3 min-h-11 shrink-0 rounded-xl border border-lilac-line bg-white px-4 text-sm outline-none focus:border-violet"
            />
          )}
          <ul className="flex max-h-96 min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pe-1 lg:max-h-none">
            {players.length === 0 && <li className="text-ink-soft">אין כרגע שחקנים על הקו</li>}
            {players.length > 0 && shown.length === 0 && (
              <li className="text-sm text-ink-soft">אין שחקנים כאלה</li>
            )}
            {shown.map((p) => (
              <PlayerRow key={p.participantId} player={p} quiz={quiz} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** One player: their answer to the current question, score, and a name to change in place. */
function PlayerRow({ player: p, quiz }: { player: Player; quiz: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const isNumber = /^[\d\s-]+$/.test(p.name);

  function start() {
    setName(isNumber ? '' : p.name);
    setState('idle');
    setEditing(true);
  }
  async function save() {
    const next = name.trim();
    if (!next || next === p.name) {
      setEditing(false);
      return;
    }
    setState('saving');
    try {
      await api(`/api/callers/${p.participantId}`, {
        method: 'PATCH',
        body: { displayName: next },
      });
      setState('saved');
      setEditing(false);
    } catch {
      setState('error');
    }
  }

  const status =
    p.correct === true
      ? { text: '✓ צדק/ה', cls: 'bg-mint text-midnight' }
      : p.correct === false
        ? { text: '✗ טעה/תה', cls: 'bg-coral/80 text-midnight' }
        : p.answered
          ? { text: '✓ ענה/תה', cls: 'bg-mint/60 text-midnight' }
          : { text: 'עוד לא ענה', cls: 'bg-haze text-ink-soft' };

  return (
    <li className="flex items-center gap-2 rounded-full bg-mist px-3 py-0.5">
      {editing ? (
        <form
          className="flex flex-1 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            autoFocus
            aria-label={`שם חדש עבור ${p.name}`}
            placeholder={isNumber ? `שם עבור ${p.name}` : 'שם'}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
            className="min-h-11 min-w-0 flex-1 rounded-full border-2 border-violet bg-white px-3 py-0.5 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={state === 'saving'}
            className="min-h-11 rounded-full bg-violet px-3 py-0.5 text-xs text-white disabled:opacity-60"
          >
            שמירה
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="ביטול שינוי השם"
            className="h-11 w-11 rounded-full px-1.5 text-sm text-ink-soft hover:bg-mist-2"
          >
            ✕
          </button>
        </form>
      ) : (
        <>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] whitespace-nowrap ${status.cls}`}
          >
            {status.text}
          </span>
          <button
            type="button"
            onClick={start}
            title="לחצו כדי לשנות את השם"
            aria-label={`${p.name}, שינוי השם`}
            className="min-h-11 flex-1 truncate text-start hover:text-violet"
            dir="auto"
          >
            {p.name}
          </button>
          <span role="status" className="text-xs empty:hidden">
            {state === 'saved' && '✓ נשמר'}
            {state === 'error' && <span className="text-danger">לא נשמר</span>}
          </span>
          {quiz && (
            <span className="font-display shrink-0 text-sm text-violet">
              {p.score.toLocaleString('he-IL')}
            </span>
          )}
          {p.hasRecording && <PlayName participantId={p.participantId} name={p.name} />}
          <button
            type="button"
            onClick={start}
            title="שינוי שם"
            aria-label={`שינוי השם של ${p.name}`}
            className="-my-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-violet hover:bg-mist-2"
          >
            ✎
          </button>
        </>
      )}
    </li>
  );
}
