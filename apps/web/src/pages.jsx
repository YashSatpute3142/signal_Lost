import { Link } from 'react-router';
import { useSession } from './socket/session.js';
import { useSettings } from './settings.js';

const Signal = () => (
  <svg viewBox="0 0 800 40" preserveAspectRatio="none" className="h-10 w-full overflow-hidden text-green" aria-hidden="true">
    <polyline className="signal" fill="none" stroke="currentColor" strokeWidth="2" points="0,20 40,20 48,6 58,34 66,20 100,20 140,20 148,6 158,34 166,20 200,20 240,20 248,6 258,34 266,20 300,20 340,20 348,6 358,34 366,20 400,20 440,20 448,6 458,34 466,20 500,20 540,20 548,6 558,34 566,20 600,20 640,20 648,6 658,34 666,20 700,20 740,20 748,6 758,34 766,20 800,20 840,20 848,6 858,34 866,20 900,20 940,20 948,6 958,34 966,20 1000,20 1040,20 1048,6 1058,34 1066,20 1100,20 1140,20 1148,6 1158,34 1166,20 1200,20 1240,20 1248,6 1258,34 1266,20 1300,20 1340,20 1348,6 1358,34 1366,20 1400,20 1440,20 1448,6 1458,34 1466,20 1500,20 1540,20 1548,6 1558,34 1566,20" />
  </svg>
);

const Page = ({ title, children }) => (
  <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 p-6">
    <h1 className="mb-3 text-4xl">{title}</h1>
    {children}
  </main>
);
const Back = () => <Link className="btn" to="/">Back to menu</Link>;

export const Menu = () => {
  const serverUp = useSession((s) => s.serverUp);
  const match = useSession((s) => s.match);
  return (
  <Page title="SIGNAL LOST">
    <Signal />
    <p className="text-dim">Two players. Two views. One way out.</p>
    {match && <Link className="btn border-green text-green" to="/match">Return to your match</Link>}
    <Link className="btn" to="/lobby">Create or join game</Link>
    <Link className="btn" to="/play">Test walk</Link>
    <Link className="btn" to="/how-to-play">How to play</Link>
    <Link className="btn" to="/settings">Settings</Link>
    <p className="text-xs text-dim">v0.1.0 · SERVER {serverUp ? 'ONLINE' : 'OFFLINE'}</p>
  </Page>
  );
};

export const HowTo = () => (
  <Page title="HOW TO PLAY">
    <h2>Explorer</h2>
    <p>You are inside the facility and see only what is near you. Find the access card, restart the generator and reach extraction within 20 minutes. Passing the security door cuts the power: the alarm sounds and the cameras go dark. Hold E at the generator for 5 seconds to restart it. Take the research data if you can, then press E at extraction. Hazards hurt, and the radio fails near them.</p>
    <h2>Operator</h2>
    <p>You see the whole map and control the electronic doors, but cannot go inside. Guide the Explorer by radio. When the power is out your cameras are off.</p>
    <h2>Test walk keys</h2>
    <p>WASD or arrows: move. Space: sprint. F: flashlight. Esc: pause.</p>
    <Back />
  </Page>
);

export function Settings() {
  const settings = useSettings();
  return (
    <Page title="SETTINGS">
      {[['showFps', 'Show frame rate']].map(([key, label]) => (
        <button key={key} className="btn" aria-pressed={settings[key]} onClick={() => settings.toggle(key)}>
          {label}: {settings[key] ? 'ON' : 'OFF'}
        </button>
      ))}
      <Back />
    </Page>
  );
}

