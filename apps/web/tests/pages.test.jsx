// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { HowTo, Menu, Settings } from '../src/pages.jsx';
import { useSession } from '../src/socket/session.js';

const show = (page) => render(<MemoryRouter>{page}</MemoryRouter>);
afterEach(cleanup);

describe('screens', () => {
  it('menu links to the test walk and the lobby', () => {
    show(<Menu />);
    expect(screen.getByRole('link', { name: 'Test walk' }).getAttribute('href')).toBe('/play');
    expect(screen.getByRole('link', { name: /create or join/i }).getAttribute('href')).toBe('/lobby');
  });
  it('menu offers the way back into a running match', () => {
    useSession.setState({ match: { matchId: 'm1', role: 'EXPLORER' } });
    show(<Menu />);
    expect(screen.getByRole('link', { name: /return to your match/i }).getAttribute('href')).toBe('/match');
    useSession.setState({ match: null });
  });
  it('how to play explains both roles', () => {
    show(<HowTo />);
    expect(screen.getByRole('heading', { name: 'Explorer' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Operator' })).toBeTruthy();
  });
  it('settings switches the frame rate display', () => {
    show(<Settings />);
    const button = screen.getByRole('button', { name: /frame rate/i });
    const before = button.getAttribute('aria-pressed');
    fireEvent.click(button);
    expect(button.getAttribute('aria-pressed')).not.toBe(before);
  });
});
