import { PlayerRole } from '@signal-lost/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import ExplorerScreen from '../features/explorer/ExplorerScreen.jsx';
import OperatorScreen from '../features/operator/OperatorScreen.jsx';
import { clearEnded, useSession } from '../socket/session.js';

const Page = ({ children }) => <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-3 p-6">{children}</main>;

const ENDINGS = {
  ABANDONED: 'The mission was abandoned. A player left, or did not come back within 60 seconds.',
};

function Ended({ ended }) {
  return (
    <Page>
      <h1 className="text-4xl">MISSION ENDED</h1>
      <p>{ENDINGS[ended.outcome] ?? ended.outcome}</p>
      <Link className="btn" to="/" onClick={clearEnded}>Back to menu</Link>
    </Page>
  );
}

export default function Match() {
  const { match, ended } = useSession();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (ended) return <Ended ended={ended} />;
  if (!match) {
    return (
      <Page>
        <h1 className="text-4xl">MATCH</h1>
        {waited ? <p>There is no match running for you.</p> : <p>Looking for your match…</p>}
        {waited && <Link className="btn" to="/">Back to menu</Link>}
      </Page>
    );
  }
  return match.role === PlayerRole.EXPLORER ? <ExplorerScreen /> : <OperatorScreen />;
}
