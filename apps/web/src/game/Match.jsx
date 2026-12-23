import { PlayerRole } from '@signal-lost/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import ExplorerScreen from '../features/explorer/ExplorerScreen.jsx';
import OperatorScreen from '../features/operator/OperatorScreen.jsx';
import ResultsScreen from '../features/results/ResultsScreen.jsx';
import { Screen } from '../pages.jsx';
import { useSession } from '../socket/session.js';

const Page = ({ children }) => <Screen width="max-w-xl" label="MATCH">{children}</Screen>;

export default function Match() {
  const { match, ended } = useSession();
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (ended) return <ResultsScreen ended={ended} />;
  if (!match) {
    return (
      <Page>
        <h1 className="title !text-5xl">MATCH</h1>
        {waited ? <p>There is no match running for you.</p> : <p>Looking for your match…</p>}
        {waited && <Link className="btn" to="/">Back to menu</Link>}
      </Page>
    );
  }
  return match.role === PlayerRole.EXPLORER ? <ExplorerScreen /> : <OperatorScreen />;
}
