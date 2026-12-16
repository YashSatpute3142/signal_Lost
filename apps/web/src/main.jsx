import '@fontsource/silkscreen';
import '@fontsource/ibm-plex-mono';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router';
import Match from './game/Match.jsx';
import Walk from './game/Walk.jsx';
import { HowTo, Menu, Settings } from './pages.jsx';
import Lobby from './features/lobby/Lobby.jsx';
import { start, useSession } from './socket/session.js';
import './styles.css';

start();

// A new match, a match we come back to after a refresh, or the end of a match: go to the match screen.
function MatchRedirect() {
  const matchId = useSession((s) => s.match?.matchId);
  const ended = useSession((s) => s.ended);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if ((matchId || ended) && pathname !== '/match') navigate('/match');
    // Only when a match starts or ends, so the player can still open other pages during a match.
  }, [matchId, ended]);
  return null;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <MatchRedirect />
      <Routes>
        <Route path="/lobby" element={<Lobby />} />
        <Route path="/play" element={<Walk />} />
        <Route path="/match" element={<Match />} />
        <Route path="/how-to-play" element={<HowTo />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Menu />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
