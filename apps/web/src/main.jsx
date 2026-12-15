import '@fontsource/silkscreen';
import '@fontsource/ibm-plex-mono';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import Walk from './game/Walk.jsx';
import { HowTo, Menu, Settings } from './pages.jsx';
import Lobby from './features/lobby/Lobby.jsx';
import { start } from './socket/session.js';
import './styles.css';

start();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/lobby" element={<Lobby />} />
        <Route path="/play" element={<Walk />} />
        <Route path="/how-to-play" element={<HowTo />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Menu />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
