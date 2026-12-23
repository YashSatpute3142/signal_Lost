// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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

describe('difficulty', () => {
  it('shows all three levels with their times and marks the chosen one', () => {
    render(<Room room={{ ...ready('a'), difficulty: 'HARD' }} userId="a" />);
    const levels = screen.getAllByRole('radio');
    expect(levels).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /hard/i }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: /easy/i }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText('20 min to escape')).toBeTruthy();
    expect(screen.getByText('12 min to escape')).toBeTruthy();
    expect(screen.getByText('8 min to escape')).toBeTruthy();
  });

  it('only the host can change it', () => {
    const host = render(<Room room={ready('a')} userId="a" />);
    expect(screen.getByRole('radio', { name: /death/i }).disabled).toBe(false);
    host.unmount();
    render(<Room room={ready('a')} userId="b" />);
    expect(screen.getByRole('radio', { name: /death/i }).disabled).toBe(true);
    expect(screen.getByText('The host chooses the difficulty.')).toBeTruthy();
  });

  it('a room without a level counts as Easy', () => {
    render(<Room room={ready('a')} userId="a" />);
    expect(screen.getByRole('radio', { name: /easy/i }).getAttribute('aria-checked')).toBe('true');
  });
});
