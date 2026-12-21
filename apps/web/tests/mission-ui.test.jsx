// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findAction } from '../src/features/explorer/actions.js';
import { carryText, formatTime } from '../src/features/mission/format.js';
import { MissionClock, ObjectivePanel } from '../src/features/mission/MissionPanel.jsx';
import { noticeFor } from '../src/features/mission/notices.js';
import OperatorScreen from '../src/features/operator/OperatorScreen.jsx';
import ResultsScreen from '../src/features/results/ResultsScreen.jsx';
import { initialMission, live, useSession } from '../src/socket/session.js';

afterEach(() => {
  cleanup();
  useSession.setState({ mission: initialMission(), feed: null, doors: [], requests: [], terminalRequests: [], terminals: {}, connected: true });
  live.restored = null;
});

const here = { x: 5.5, y: 5.5 };
const near = (type, id = 'thing') => ({ visibleTiles: [], visibleObjects: [{ id, type, x: 5, y: 5 }] });

describe('E key prompts for the mission', () => {
  it('takes items with one press, and says what each one is', () => {
    expect(findAction(near('RESEARCH_DATA'), here)).toMatchObject({ event: 'interaction:request', label: 'Take research sample' });
    expect(findAction(near('BATTERY'), here)).toMatchObject({ label: 'Take battery (+50%)', done: 'Battery inserted: +50%.' });
    expect(findAction(near('ACCESS_CARD', 'access-card'), here).label).toBe('Take access card');
    expect(findAction(near('ACCESS_CARD', 'access-card-2'), here).label).toBe('Take extraction keycard');
    expect(findAction(near('BATTERY'), { x: 8, y: 5.5 })).toBeNull(); // out of reach
  });

  it('asks for a hold at the generator only while it needs restarting', () => {
    expect(findAction(near('GENERATOR'), here, { GENERATOR: 'LOCKED' })).toBeNull(); // the power is still on
    expect(findAction(near('GENERATOR'), here, { GENERATOR: 'AVAILABLE' })).toMatchObject({ hold: true, event: 'interaction:request' });
    expect(findAction(near('GENERATOR'), here, { GENERATOR: 'IN_PROGRESS' }).hold).toBe(true);
    expect(findAction(near('GENERATOR'), here, { GENERATOR: 'COMPLETED' })).toBeNull();
    expect(findAction(near('GENERATOR'), here)).toBeNull();
  });

  it('walks a terminal through offline, ask, wait, hold, done', () => {
    const at = (objectives, terminals = {}) => findAction(near('TERMINAL', 'terminal-1'), here, objectives, terminals);
    expect(at({ TERMINALS: 'LOCKED' })).toMatchObject({ label: 'Terminal offline', event: null }); // information only
    expect(at({})).toMatchObject({ label: 'Terminal offline', event: null });
    expect(at({ TERMINALS: 'AVAILABLE' })).toMatchObject({ label: 'Request terminal access', event: 'interaction:request' });
    expect(at({ TERMINALS: 'AVAILABLE' })).not.toHaveProperty('hold');
    expect(at({ TERMINALS: 'AVAILABLE' }, { 'terminal-1': 'REQUESTED' })).toMatchObject({ label: expect.stringMatching(/waiting for the operator/i), event: null });
    expect(at({ TERMINALS: 'IN_PROGRESS' }, { 'terminal-1': 'APPROVED' })).toMatchObject({ hold: true, event: 'interaction:request', label: 'to download the logs' });
    expect(at({ TERMINALS: 'IN_PROGRESS' }, { 'terminal-1': 'DONE' })).toBeNull();
    expect(at({ TERMINALS: 'COMPLETED' })).toBeNull();
  });

  it('shows extraction as offline information until it is open', () => {
    const offline = findAction(near('EXTRACTION'), here, { EXTRACTION: 'LOCKED' });
    expect(offline.label).toMatch(/offline/i);
    expect(offline.event).toBeNull(); // pressing E does nothing
    expect(findAction(near('EXTRACTION'), here, { EXTRACTION: 'AVAILABLE' })).toMatchObject({ label: 'Extract', event: 'interaction:request' });
    expect(findAction(near('EXTRACTION'), here, { EXTRACTION: 'COMPLETED' })).toBeNull();
  });

  it('never offers hazards', () => {
    expect(findAction(near('HAZARD'), here)).toBeNull();
  });
});

describe('messages and the clock', () => {
  it('writes short notices only for what the screen does not already show', () => {
    expect(noticeFor({ result: 'COLLECTED' })).toBe('Collected.');
    expect(noticeFor({ result: 'REQUESTED' })).toMatch(/waiting for the operator/i);
    expect(noticeFor({ result: 'APPROVED' })).toMatch(/hold e/i);
    expect(noticeFor({ result: 'RESTORED' })).toMatch(/power restored/i);
    expect(noticeFor({ result: 'CANCELLED' })).toMatch(/interrupted/i);
    expect(noticeFor({ result: 'OPEN' })).toBe('');
    expect(noticeFor({ result: 'STARTED' })).toBe('');
  });

  it('formats time as minutes and seconds, counting a started second', () => {
    expect(formatTime(1200000)).toBe('20:00');
    expect(formatTime(61000)).toBe('01:01');
    expect(formatTime(59001)).toBe('01:00');
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(-5)).toBe('00:00');
  });

  it('describes what the Explorer carries', () => {
    expect(carryText([])).toBe('');
    expect(carryText(['access-card'])).toBe('Access card');
    expect(carryText(['access-card', 'research-data-2', 'access-card-2', 'research-data-1'])).toBe('Access card, Extraction keycard, Research samples ×2');
  });

  it('shows the clock, marks a pause, and warns in words and colour when time is short', () => {
    useSession.setState({ mission: { ...initialMission(), remainingMs: 95000, paused: true } });
    render(<MissionClock />);
    const clock = screen.getByLabelText('Time remaining');
    expect(clock.textContent).toBe('01:35 · PAUSED');
    expect(clock.className).toContain('text-[#ff8a70]');
    expect(screen.queryByLabelText('Lockdown countdown')).toBeNull();
  });

  it('shows the lockdown countdown beside the clock while there is one', () => {
    useSession.setState({ mission: { ...initialMission(), lockdownMs: 187000 } });
    render(<MissionClock />);
    expect(screen.getByLabelText('Lockdown countdown').textContent).toBe('LOCKDOWN 03:07');
  });

  it('lists the objectives with a word for each state and the counts', () => {
    useSession.setState({
      mission: {
        ...initialMission(),
        objectives: { GENERATOR: 'IN_PROGRESS', TERMINALS: 'AVAILABLE', RESEARCH_DATA: 'IN_PROGRESS', EXTRACTION: 'LOCKED' },
        counts: { TERMINALS: { done: 0, total: 2 }, RESEARCH_DATA: { done: 1, total: 3 } },
      },
    });
    const { container } = render(<ObjectivePanel />);
    const item = (key) => container.querySelector(`[data-objective="${key}"]`).textContent;
    expect(item('GENERATOR')).toContain('[IN PROGRESS] Restart the generator');
    expect(item('TERMINALS')).toContain('[TO DO] Download the facility logs (0/2)');
    expect(item('RESEARCH_DATA')).toContain('[IN PROGRESS] Recover the research samples (1/3) (optional)');
    expect(item('EXTRACTION')).toContain('[LOCKED] Reach extraction');
    expect(container.querySelectorAll('li')).toHaveLength(4);
  });
});

const lines = (n) => [
  { key: 'GENERATOR', points: n.generator ? 500 : 0, earned: Boolean(n.generator) },
  { key: 'TERMINALS', points: (n.terminals ?? 0) * 150, earned: (n.terminals ?? 0) > 0, amount: n.terminals ?? 0 },
  { key: 'RESEARCH_DATA', points: (n.samples ?? 0) * 100, earned: (n.samples ?? 0) > 0, amount: n.samples ?? 0 },
  { key: 'ESCAPE', points: n.escape ? 500 : 0, earned: Boolean(n.escape) },
  { key: 'TIME_BONUS', points: n.escape ? 700 : 0, earned: Boolean(n.escape), amount: n.escape ? 700 : 0 },
  { key: 'HEALTH_BONUS', points: n.escape ? 225 : 0, earned: Boolean(n.escape), amount: n.escape ? 75 : 0 },
];
const objectivesOf = (generator, terminals, samples, extraction) => [
  { key: 'GENERATOR', status: generator },
  { key: 'TERMINALS', status: terminals[0], done: terminals[1], total: 2 },
  { key: 'RESEARCH_DATA', status: samples[0], done: samples[1], total: 3 },
  { key: 'EXTRACTION', status: extraction },
];
const results = (ended) => render(<MemoryRouter><ResultsScreen ended={ended} /></MemoryRouter>);

describe('results screen', () => {
  it('explains a success line by line, with counts, and offers play again or leave', () => {
    results({
      outcome: 'SUCCESS', reason: 'EXTRACTED', score: 2725, durationMs: 500000, health: 75,
      objectives: objectivesOf('COMPLETED', ['COMPLETED', 2], ['COMPLETED', 3], 'COMPLETED'),
      breakdown: lines({ generator: true, terminals: 2, samples: 3, escape: true }),
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('MISSION COMPLETE');
    expect(screen.getByText('The Explorer escaped with every research sample.')).toBeTruthy();
    expect(screen.getByText('08:20')).toBeTruthy();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Facility logs downloaded: 2 of 2')).toBeTruthy();
    expect(within(table).getByText('Research samples recovered: 3 of 3')).toBeTruthy();
    expect(within(table).getByText('Time left: 700 s')).toBeTruthy();
    expect(within(table).getByText('Health left: 75')).toBeTruthy();
    expect(within(table).getByText('2725')).toBeTruthy(); // the total
    const again = screen.getByRole('link', { name: 'Play again' });
    expect(again.getAttribute('href')).toBe('/lobby');
    expect(screen.getByRole('button', { name: 'Leave game' })).toBeTruthy();
    expect(screen.queryByText('Back to menu')).toBeNull();
  });

  it('says why a failed mission scored what it did, and why it ended', () => {
    const { container } = results({
      outcome: 'FAILURE', reason: 'TIME_UP', score: 650, durationMs: 1200000, health: 100,
      objectives: objectivesOf('COMPLETED', ['FAILED', 1], ['FAILED', 0], 'FAILED'),
      breakdown: lines({ generator: true, terminals: 1 }),
    });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('MISSION FAILED');
    expect(screen.getByText('Time ran out before the Explorer escaped.')).toBeTruthy();
    expect(screen.getByText('Facility logs downloaded: 1 of 2')).toBeTruthy();
    expect(screen.getByText('No research samples recovered')).toBeTruthy();
    expect(screen.getByText('Time bonus: only when the Explorer escapes')).toBeTruthy();
    expect(screen.getByText('Health bonus: only when the Explorer escapes')).toBeTruthy();
    expect(screen.getByText('Generator restarted')).toBeTruthy();
    expect(container.textContent).toContain('Download the facility logs (1/2)');
    expect(container.textContent).toContain('Recover the research samples (0/3)');
  });

  it('tells apart a lost Explorer, a lockdown, a partial success and an abandoned mission', () => {
    const base = { score: 0, durationMs: 90000, health: 100, objectives: objectivesOf('FAILED', ['FAILED', 0], ['FAILED', 0], 'FAILED'), breakdown: lines({}) };
    results({ ...base, outcome: 'FAILURE', reason: 'EXPLORER_DOWN', health: 0 });
    expect(screen.getByText('The Explorer was lost.')).toBeTruthy();
    cleanup();
    results({ ...base, outcome: 'FAILURE', reason: 'LOCKDOWN' });
    expect(screen.getByText(/went into lockdown/i)).toBeTruthy();
    cleanup();
    results({ ...base, outcome: 'PARTIAL_SUCCESS', reason: 'EXTRACTED', score: 1900, breakdown: lines({ generator: true, terminals: 2, samples: 2, escape: true }) });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('PARTIAL SUCCESS');
    expect(screen.getByText(/some research samples were left behind/i)).toBeTruthy();
    cleanup();
    results({ ...base, outcome: 'ABANDONED', reason: 'ABANDONED' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('MISSION ENDED');
    expect(screen.queryByRole('table')).toBeNull(); // nothing to score
    expect(screen.getByRole('link', { name: 'Back to lobby' }).getAttribute('href')).toBe('/lobby');
  });
});

describe('Operator screen without power', () => {
  it('shows the power failure, red cameras and an offline picture', () => {
    globalThis.window.HTMLCanvasElement.prototype.getContext = vi.fn(() => new Proxy({}, { get: () => () => {}, set: () => true }));
    live.restored = { explorer: { position: { x: 1, y: 1 }, health: 100, roomId: null }, map: { tiles: ['###', '#.#'], rooms: [], doors: [], cameras: [{ id: 'cam-01', name: 'West corridor', x: 1, y: 1 }] } };
    useSession.setState({ mission: { ...initialMission(), power: false, alarm: true, cameras: { 'cam-01': false } }, feed: { cameraId: 'cam-01', tiles: [], entities: [] } });
    render(<MemoryRouter><OperatorScreen /></MemoryRouter>);
    expect(screen.getByText('POWER FAILURE · ALARM')).toBeTruthy();
    const camera = screen.getByRole('button', { name: 'Camera West corridor (offline)' });
    expect(camera.textContent).toBe('X');
    fireEvent.click(camera);
    expect(screen.getByText('CAMERA OFFLINE · NO POWER')).toBeTruthy();
  });
});

describe('Operator terminal requests', () => {
  it('shows each request with an approve button, and nothing when there are none', () => {
    globalThis.window.HTMLCanvasElement.prototype.getContext = vi.fn(() => new Proxy({}, { get: () => () => {}, set: () => true }));
    live.restored = { explorer: { position: { x: 1, y: 1 }, health: 100, roomId: null }, map: { tiles: ['###', '#.#'], rooms: [], doors: [], cameras: [] } };
    render(<MemoryRouter><OperatorScreen /></MemoryRouter>);
    expect(screen.queryByText('Terminal requests')).toBeNull();
    cleanup();
    useSession.setState({ terminalRequests: [{ terminalId: 'terminal-2', name: 'Server room terminal' }] });
    render(<MemoryRouter><OperatorScreen /></MemoryRouter>);
    expect(screen.getByText('Terminal requests')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe('Explorer asks for access: Server room terminal.');
    expect(screen.getByRole('button', { name: 'Approve access' })).toBeTruthy();
    useSession.setState({ terminalRequests: [] });
  });
});
