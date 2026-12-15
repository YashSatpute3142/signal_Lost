// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Room } from '../src/features/lobby/Lobby.jsx';

it('shows the code, both slots and each ready state', () => {
  const room = { code: 'K7QX2M', status: 'FULL', players: [{ userId: 'a', username: 'one', role: 'EXPLORER', ready: true, connected: true }] };
  render(<Room room={room} userId="a" />);
  expect(screen.getByText('K7QX2M')).toBeTruthy();
  expect(screen.getByText('✔ READY')).toBeTruthy();
  expect(screen.getByText('Waiting for a player…')).toBeTruthy();
});
