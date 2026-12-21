import { OBJECTIVES } from '@signal-lost/shared';
import { useSession } from '../../socket/session.js';
import { STATUS, formatTime } from './format.js';

const LOW_TIME_MS = 2 * 60 * 1000;

// The countdown, shown in the header of both screens.
export function MissionClock() {
  const { remainingMs, paused, lockdownMs } = useSession((s) => s.mission);
  return (
    <span className="flex items-center gap-3 font-head tabular-nums">
      <span className={remainingMs <= LOW_TIME_MS ? 'text-[#ff8a70]' : 'text-amber'} aria-label="Time remaining">
        {formatTime(remainingMs)}{paused && ' · PAUSED'}
      </span>
      {lockdownMs !== null && (
        <span className="border-2 border-[#c4483b] px-2 text-[#ff8a70]" aria-label="Lockdown countdown">LOCKDOWN {formatTime(lockdownMs)}</span>
      )}
    </span>
  );
}

export function ObjectivePanel() {
  const { objectives, counts } = useSession((s) => s.mission);
  return (
    <div>
      <h2 className="text-sm">Objectives</h2>
      <ul className="flex flex-col gap-1">
        {OBJECTIVES.map(({ key, title, optional }) => {
          const status = STATUS[objectives[key]] ?? STATUS.LOCKED;
          return (
            <li key={key} data-objective={key} data-status={objectives[key]}>
              <span className={`font-head text-xs ${status.color}`}>[{status.label}]</span> {title}
              {counts[key] && <span className="text-dim"> ({counts[key].done}/{counts[key].total})</span>}
              {optional && <span className="text-dim"> (optional)</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
