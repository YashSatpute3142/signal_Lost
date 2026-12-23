import { DIFFICULTY } from '@signal-lost/shared';
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router';
import { play, unlock } from './audio/engine.js';
import PixelScene, { Portrait } from './game/PixelScene.jsx';
import { useSession } from './socket/session.js';
import { useSettings } from './settings.js';

const Signal = () => (
  <svg viewBox="0 0 800 40" preserveAspectRatio="none" className="h-8 w-full overflow-hidden text-green" aria-hidden="true">
    <polyline className="signal" fill="none" stroke="currentColor" strokeWidth="2" points="0,20 40,20 48,6 58,34 66,20 100,20 140,20 148,6 158,34 166,20 200,20 240,20 248,6 258,34 266,20 300,20 340,20 348,6 358,34 366,20 400,20 440,20 448,6 458,34 466,20 500,20 540,20 548,6 558,34 566,20 600,20 640,20 648,6 658,34 666,20 700,20 740,20 748,6 758,34 766,20 800,20 840,20 848,6 858,34 866,20 900,20 940,20 948,6 958,34 966,20 1000,20 1040,20 1048,6 1058,34 1066,20 1100,20 1140,20 1148,6 1158,34 1166,20 1200,20 1240,20 1248,6 1258,34 1266,20 1300,20 1340,20 1348,6 1358,34 1366,20 1400,20 1440,20 1448,6 1458,34 1466,20 1500,20 1540,20 1548,6 1558,34 1566,20" />
  </svg>
);

// The frame every menu screen shares: the steel room, a hazard strip, and a place for the content.
export const Screen = ({ children, width = 'max-w-3xl', label = 'SIGNAL RELAY STATION 7' }) => (
  <div className="screen">
    <div className="hazard-bar" aria-hidden="true" />
    <main className={`mx-auto flex min-h-[calc(100vh-10px)] flex-col justify-center gap-5 p-6 ${width}`}>
      <p className="font-head text-xs tracking-widest text-dim" aria-hidden="true">{label}</p>
      {children}
    </main>
  </div>
);
const Back = () => <Link className="btn" data-sound="back" to="/">Back to menu</Link>;
const Key = ({ children }) => <kbd className="border-2 border-metal bg-deep px-1.5 font-head text-xs text-text">{children}</kbd>;

const MENU = [
  { to: '/lobby', label: 'Create or join game' },
  { to: '/play', label: 'Test walk' },
  { to: '/how-to-play', label: 'How to play' },
  { to: '/settings', label: 'Settings' },
];

export const Menu = () => {
  const serverUp = useSession((s) => s.serverUp);
  const match = useSession((s) => s.match);
  const navigate = useNavigate();
  // The number keys open the menu items.
  useEffect(() => {
    const onKey = (event) => {
      if (event.target.tagName === 'INPUT' || event.ctrlKey || event.metaKey || event.altKey) return;
      const item = MENU[Number(event.key) - 1];
      if (item) navigate(item.to);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <Screen width="max-w-6xl">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <div className="flex flex-col gap-5">
          <h1 className="title">SIGNAL <span className="flick">L</span>OST</h1>
          <Signal />
          <p className="text-dim">Two players. Two views. One way out.</p>
          <nav aria-label="Main menu" className="flex flex-col gap-3">
            {match && <Link className="btn btn-go" to="/match">Return to your match</Link>}
            {MENU.map(({ to, label }, i) => <Link key={to} className="btn" data-key={i + 1} to={to}>{label}</Link>)}
          </nav>
        </div>
        <section className="panel" aria-label="Facility camera">
          <span className="tab"><span className="led bad blink" aria-hidden="true" /> CAM 04 · LIVE</span>
          <PixelScene className="block aspect-video w-full border-2 border-dark" />
          <p className="mt-2 flex justify-between font-head text-xs text-dim"><span>SECTOR 7 · CORRIDOR B</span><span>POWER: LOW</span></p>
        </section>
      </div>
      <p className="font-head text-xs text-dim">v0.1.0 · <span className={`led ${serverUp ? 'on' : 'bad'}`} aria-hidden="true" /> SERVER {serverUp ? 'ONLINE' : 'OFFLINE'}</p>
    </Screen>
  );
};

const LEVEL_NOTE = { EASY: 'text-green', HARD: 'text-amber', DEATH: 'text-coral' };
export const minutes = (ms) => `${ms / 60000} min`;

export const HowTo = () => (
  <Screen label="OPERATIONS MANUAL">
    <h1 className="title !text-5xl sm:!text-6xl">HOW TO PLAY</h1>
    <div className="grid gap-6 md:grid-cols-2">
      <section className="panel">
        <span className="tab">Role 01</span>
        <div className="flex items-start gap-4">
          <Portrait kind="EXPLORER" />
          <h2 className="text-xl">Explorer</h2>
        </div>
        <p className="mt-3">You are inside the facility. Your flashlight lights a beam in the direction you face, and you see only a little around you. Everything else is black. Find the access card, restart the generator and reach extraction before time runs out. Passing the security door cuts the power: the alarm sounds and the cameras go dark. Hold E at the generator for 5 seconds. Take the research data if you can, then press E at extraction. Hazards hurt, and the radio fails near them.</p>
      </section>
      <section className="panel">
        <span className="tab">Role 02</span>
        <div className="flex items-start gap-4">
          <Portrait kind="OPERATOR" />
          <h2 className="text-xl">Operator</h2>
        </div>
        <p className="mt-3">You see the whole map and control the electronic doors, but cannot go inside. Guide the Explorer by radio and voice. Approve terminal access when asked. When the power is out your cameras are off.</p>
      </section>
    </div>
    <section className="panel">
      <span className="tab">Difficulty</span>
      <ul className="grid gap-2 sm:grid-cols-3">
        {Object.entries(DIFFICULTY).map(([key, level]) => (
          <li key={key}><b className={`font-head ${LEVEL_NOTE[key]}`}>{level.label}</b><br />{minutes(level.matchMs)} · lockdown {minutes(level.lockdownMs)} · score ×{level.scoreMultiplier}</li>
        ))}
      </ul>
    </section>
    <section className="panel">
      <span className="tab">Controls</span>
      <p className="leading-8">
        <Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> or arrows: move and turn · <Key>Space</Key> sprint · <Key>F</Key> flashlight · <Key>E</Key> use · <Key>Esc</Key> pause (test walk)
      </p>
    </section>
    <Back />
  </Screen>
);

export function Settings() {
  const settings = useSettings();
  const test = (name) => {
    unlock();
    play(name);
  };
  return (
    <Screen label="CONTROL PANEL">
      <h1 className="title !text-5xl sm:!text-6xl">SETTINGS</h1>
      <section className="panel grid gap-3">
        <span className="tab">Sound</span>
        <button className="btn" aria-pressed={settings.sound} onClick={() => settings.toggle('sound')}>Sound: {settings.sound ? 'ON' : 'OFF'}</button>
        <label className="grid gap-1 font-head text-sm">
          <span className="flex justify-between"><span>Volume</span><span>{Math.round(settings.volume * 100)}%</span></span>
          <input type="range" min="0" max="100" step="5" value={Math.round(settings.volume * 100)} onChange={(e) => settings.set({ volume: Number(e.target.value) / 100 })} onMouseUp={() => test('doorOpen')} onKeyUp={() => test('uiClick')} className="w-full accent-amber" />
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Sound test">
          {[['Door', 'doorOpen'], ['Pickup', 'cardPickup'], ['Radio', 'radioIn'], ['Alarm', 'powerFail'], ['Shock', 'hurt']].map(([label, name]) => (
            <button key={name} className="btn !w-auto !py-1 !text-sm" onClick={() => test(name)}>Test: {label}</button>
          ))}
        </div>
      </section>
      <section className="panel grid gap-3">
        <span className="tab">Display</span>
        <button className="btn" aria-pressed={settings.reduceMotion} onClick={() => settings.toggle('reduceMotion')}>Reduce motion: {settings.reduceMotion ? 'ON' : 'OFF'}</button>
        <p className="text-sm text-dim">Stops the flashing alarm, the moving menu picture and the screen slides. Your system setting is also respected.</p>
        <button className="btn" aria-pressed={settings.showFps} onClick={() => settings.toggle('showFps')}>Show frame rate: {settings.showFps ? 'ON' : 'OFF'}</button>
      </section>
      <Back />
    </Screen>
  );
}
