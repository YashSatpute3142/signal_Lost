import { EVENTS, RADIO, SIGNAL_ROLES } from '@signal-lost/shared';
import { useEffect, useRef, useState } from 'react';
import { sendRadio, send, useSession } from '../../socket/session.js';
import { joinVoice, stopVoice, talk, toggleMute, useVoice } from '../voice/voice.js';

const label = (type) => type.replaceAll('_', ' ');
const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const noFocus = (e) => e.preventDefault(); // so Space keeps meaning sprint after a click

export default function RadioPanel({ role, held }) {
  const radio = useSession((s) => s.radio);
  const { status, talking, muted, problem } = useVoice();
  const [text, setText] = useState('');
  const input = useRef(null);
  const list = useRef(null);

  useEffect(() => { list.current.scrollTop = list.current.scrollHeight; }, [radio]);
  useEffect(() => {
    const down = (e) => {
      if (e.target === input.current) return;
      if (e.key === 'Enter' && e.target === document.body) { e.preventDefault(); input.current.focus(); }
      if (e.key === 'Shift') talk(true);
    };
    const up = (e) => e.key === 'Shift' && talk(false);
    const blur = () => talk(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      stopVoice();
    };
  }, []);

  const key = (e) => {
    if (e.key === 'Escape') input.current.blur();
    if (e.key !== 'Enter') return;
    if (text.trim() && !held) { sendRadio(text.trim()); setText(''); }
    else input.current.blur();
  };

  return (
    <section className="grid gap-3 border-b-2 border-metal p-3 text-sm lg:grid-cols-[1fr_19rem]" aria-label="Radio">
      <div className="flex min-w-0 flex-col gap-2">
        <ul ref={list} className="h-28 overflow-y-auto border-2 border-metal bg-dark p-2" aria-live="polite">
          {radio.length === 0 && <li className="text-dim">No radio traffic yet. Press Enter to write.</li>}
          {radio.map((m) => (
            <li key={m.id ?? `${m.type}${m.senderRole}${m.sentAt}`} className="break-words">
              <span className="text-dim">{time(m.sentAt)} </span>
              <span className={m.senderRole === role ? 'text-green' : 'text-amber'}>{m.senderRole === role ? 'YOU' : m.senderRole}: </span>
              {m.kind === 'signal' ? <strong className="text-amber">[SIGNAL] {label(m.type)}</strong> : m.content}
              {m.kind === 'radio' && m.senderRole === role && <span className={m.status === 'FAILED' ? 'text-[#ff8a70]' : 'text-dim'}> · {m.status}</span>}
            </li>
          ))}
        </ul>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={key} maxLength={RADIO.MAX_LENGTH}
          className="w-full border-2 border-metal bg-dark px-2 py-1" placeholder="Message, then Enter (Esc to go back)" aria-label="Radio message" />
        <div className="flex flex-wrap gap-1">
          {SIGNAL_ROLES[role].map((type) => (
            <button key={type} disabled={held} onMouseDown={noFocus} onClick={() => send(EVENTS.SIGNAL_SEND, { type })}
              className="border-2 border-metal px-2 py-1 font-head text-xs hover:border-amber hover:text-amber">{label(type)}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-col items-start gap-2 font-head">
        <h2 className="text-sm">Voice</h2>
        <p className={status === 'CONNECTED' ? 'text-green' : 'text-dim'}>{status === 'WAITING' ? 'WAITING FOR PARTNER' : status}</p>
        {status === 'OFF' ? <button className="btn" disabled={held} onMouseDown={noFocus} onClick={joinVoice}>Join voice</button> : (
          <>
            <p className={talking && !muted ? 'text-amber' : 'text-dim'}>{muted ? 'MUTED' : talking ? '● TRANSMITTING' : 'HOLD [SHIFT] TO TALK'}</p>
            <div className="flex gap-2">
              <button className="btn" onMouseDown={noFocus} onClick={toggleMute}>{muted ? 'Unmute' : 'Mute'}</button>
              <button className="btn" onMouseDown={noFocus} onClick={() => stopVoice()}>Leave voice</button>
            </div>
          </>
        )}
        <p role="status" className="text-amber">{problem}</p>
      </div>
    </section>
  );
}
