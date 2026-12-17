// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findAction } from '../src/features/explorer/actions.js';
import OperatorScreen from '../src/features/operator/OperatorScreen.jsx';
import { live, useSession } from '../src/socket/session.js';

afterEach(cleanup);

describe('Explorer E key', () => {
  const view = (type) => ({ visibleTiles: [{ x: 3, y: 1, type }], visibleObjects: [{ id: 'd1', type: 'DOOR', x: 3, y: 1 }] });
  it('offers the right action for a door in reach, and nothing when far', () => {
    expect(findAction(view('DOOR_LOCKED'), { x: 2.5, y: 1.5 }).event).toBe('door:unlock-request');
    expect(findAction(view('DOOR_CLOSED'), { x: 2.5, y: 1.5 }).label).toBe('Open door');
    expect(findAction(view('DOOR_OPEN'), { x: 2.5, y: 1.5 }).label).toBe('Close door');
    expect(findAction(view('DOOR_CLOSED'), { x: 0.5, y: 1.5 })).toBeNull();
  });
});

describe('Operator screen', () => {
  it('shows cameras and the locked door with the Explorer request', () => {
    globalThis.window.HTMLCanvasElement.prototype.getContext = vi.fn(() => new Proxy({}, { get: () => () => {}, set: () => true }));
    const door = { id: 'door-security', x: 1, y: 0, electronic: true, state: 'LOCKED' };
    live.restored = {
      explorer: { position: { x: 1, y: 1 }, health: 100, roomId: null },
      map: { tiles: ['###', '#.#'], rooms: [], doors: [door], cameras: [{ id: 'cam-01', name: 'West corridor', x: 1, y: 1 }] },
    };
    useSession.setState({ doors: [door], requests: ['door-security'], user: { id: 'u1' } });
    useSession.setState({ connected: true });
    render(<MemoryRouter><OperatorScreen /></MemoryRouter>);
    expect(screen.getByRole('alert').textContent).toMatch(/asks you to unlock/i);
    expect(screen.getByRole('button', { name: 'Unlock door' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Camera West corridor' }));
    expect(screen.getByText('Tuning…')).toBeTruthy();
    expect(screen.queryByText(/temporary/i)).toBeNull();
  });
});
