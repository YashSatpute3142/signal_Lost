import { OBJECTIVES } from '@signal-lost/shared';
import { EVENTS } from '@signal-lost/shared';
import { Link, useNavigate } from 'react-router';
import { STATUS, formatTime } from '../mission/format.js';
import { clearEnded, send, useSession } from '../../socket/session.js';

const TITLES = { SUCCESS: 'MISSION COMPLETE', PARTIAL_SUCCESS: 'PARTIAL SUCCESS', FAILURE: 'MISSION FAILED', ABANDONED: 'MISSION ENDED' };

const WHY = {
  EXTRACTED: { SUCCESS: 'The Explorer escaped with every research sample.', PARTIAL_SUCCESS: 'The Explorer escaped, but some research samples were left behind.' },
  EXPLORER_DOWN: 'The Explorer was lost.',
  TIME_UP: 'Time ran out before the Explorer escaped.',
  LOCKDOWN: 'The facility went into lockdown before the generator was restarted.',
  ABANDONED: 'The mission was abandoned. A player left, or did not come back within 60 seconds.',
};
const why = ({ outcome, reason }) => (reason === 'EXTRACTED' ? WHY.EXTRACTED[outcome] : WHY[reason]) ?? 'The mission is over.';

// Every line says what it is for, and why it is zero when it is.
const LINES = {
  GENERATOR: { yes: () => 'Generator restarted', no: 'Generator not restarted' },
  RESEARCH_DATA: { yes: (l, o) => `Research samples recovered: ${l.amount} of ${o?.total ?? l.amount}`, no: 'No research samples recovered' },
  ESCAPE: { yes: () => 'Explorer escaped', no: 'Explorer did not escape' },
  TERMINALS: { yes: (l, o) => `Facility logs downloaded: ${l.amount} of ${o?.total ?? l.amount}`, no: 'No facility logs downloaded' },
  TIME_BONUS: { yes: (l) => `Time left: ${l.amount} s`, no: 'Time bonus: only when the Explorer escapes' },
  HEALTH_BONUS: { yes: (l) => `Health left: ${l.amount}`, no: 'Health bonus: only when the Explorer escapes' },
};
const lineText = (line, objectives) => (line.earned ? LINES[line.key].yes(line, objectives.find((o) => o.key === line.key)) : LINES[line.key].no);

export default function ResultsScreen({ ended }) {
  const { outcome, score, durationMs, health, objectives, breakdown } = ended;
  const abandoned = outcome === 'ABANDONED';
  const navigate = useNavigate();
  const room = useSession((s) => s.room);
  // Leaving takes the player out of the next lobby too, so the other player waits there alone.
  const leave = async () => {
    if (room) await send(EVENTS.ROOM_LEAVE);
    clearEnded();
    navigate('/');
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 p-6">
      <h1 className="text-4xl">{TITLES[outcome] ?? 'MISSION ENDED'}</h1>
      <p>{why(ended)}</p>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <div className="box"><dt className="font-head text-xs text-dim">TIME</dt><dd className="font-head text-xl tabular-nums">{formatTime(durationMs)}</dd></div>
        <div className="box"><dt className="font-head text-xs text-dim">EXPLORER HEALTH</dt><dd className="font-head text-xl">{Math.round(health)}</dd></div>
        <div className="box col-span-2 sm:col-span-1"><dt className="font-head text-xs text-dim">SCORE</dt><dd className="font-head text-xl text-amber">{score}</dd></div>
      </dl>

      <section className="box">
        <h2 className="mb-2 text-lg">Objectives</h2>
        <ul className="flex flex-col gap-1">
          {OBJECTIVES.map(({ key, title, optional }) => {
            const status = STATUS[objectives.find((o) => o.key === key)?.status] ?? STATUS.FAILED;
            const entry = objectives.find((o) => o.key === key);
            return (
              <li key={key}>
                <span className={`font-head text-xs ${status.color}`}>[{status.label}]</span> {title}
                {entry?.total !== undefined && <span className="text-dim"> ({entry.done}/{entry.total})</span>}
                {optional && <span className="text-dim"> (optional)</span>}
              </li>
            );
          })}
        </ul>
      </section>

      {!abandoned && (
        <section className="box">
          <h2 className="mb-2 text-lg">Score</h2>
          <table className="w-full">
            <caption className="sr-only">How the score was made</caption>
            <thead className="sr-only"><tr><th>Item</th><th>Points</th></tr></thead>
            <tbody>
              {breakdown.map((line) => (
                <tr key={line.key} className={line.earned ? '' : 'text-dim'}>
                  <td className="py-0.5">{lineText(line, objectives)}</td>
                  <td className="py-0.5 text-right font-head tabular-nums">{line.points}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="border-t-2 border-metal"><th scope="row" className="pt-1 text-left font-head text-amber">TOTAL</th><td className="pt-1 text-right font-head text-amber tabular-nums">{score}</td></tr></tfoot>
          </table>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <Link className="btn" to="/lobby" onClick={clearEnded}>{abandoned ? 'Back to lobby' : 'Play again'}</Link>
        <button className="btn" onClick={leave}>Leave game</button>
      </div>
      <p className="text-sm text-dim">
        {abandoned ? 'Back to lobby: make or join a new game.' : 'Play again: back to the lobby with the same player. You can swap roles there and start a new mission. Leave game: back to the menu.'}
      </p>
    </main>
  );
}
