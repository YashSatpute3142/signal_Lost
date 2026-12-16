// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Room } from '../src/features/lobby/Lobby.jsx';

afterEach(cleanup);

it('shows the code, both slots and each ready state', () => {
  const room = { code: 'K7QX2M', status: 'FULL', players: [{ userId: 'a', username: 'one', role: 'EXPLORER', ready: true, connected: true }] };
  render(<Room room={room} userId="a" />);
  expect(screen.getByText('K7QX2M')).toBeTruthy();
  expect(screen.getByText('✔ READY')).toBeTruthy();
  expect(screen.getByText('Waiting for a player…')).toBeTruthy();
});

const ready = (hostId) => ({ code: 'K7QX2M', status: 'READY', hostId, players: [
  { userId: 'a', username: 'one', role: 'EXPLORER', ready: true, connected: true },
  { userId: 'b', username: 'two', role: 'OPERATOR', ready: true, connected: true },
] });

it('only the host gets a Start button, once both are ready', () => {
  const host = render(<Room room={ready('a')} userId="a" />);
  expect(screen.getByRole('button', { name: 'Start game' }).disabled).toBe(false);
  host.unmount();
  render(<Room room={ready('a')} userId="b" />);
  expect(screen.queryByRole('button', { name: 'Start game' })).toBeNull();
  expect(screen.getByText('Waiting for the host to start')).toBeTruthy();
});

it('keeps Start disabled until both are ready', () => {
  const room = { ...ready('a'), status: 'FULL' };
  render(<Room room={room} userId="a" />);
  expect(screen.getByText('Start game needs two ready players').disabled).toBe(true);
});
