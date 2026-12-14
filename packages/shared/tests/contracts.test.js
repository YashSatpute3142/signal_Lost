import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as shared from '../index.js';

const { EVENTS, socketSchemas, registerSchema } = shared;
const schema = readFileSync(new URL('../../../prisma/schema.prisma', import.meta.url), 'utf8');
const input = { sequence: 1, direction: { x: 1, y: 0 }, sprint: false };

describe('contracts', () => {
  it('only has schemas for known events', () => {
    const names = Object.values(EVENTS);
    for (const name of Object.keys(socketSchemas)) expect(names).toContain(name);
  });

  it('matches the Prisma enums', () => {
    for (const name of ['PlayerRole', 'RoomStatus', 'MatchStatus', 'MatchOutcome', 'ObjectiveStatus', 'RadioStatus']) {
      const block = schema.match(new RegExp(`enum ${name} \\{([^}]*)\\}`))[1];
      expect(block.trim().split(/\s+/)).toEqual(Object.values(shared[name]));
    }
  });
});

describe('validation', () => {
  it('accepts movement and rejects a client position or extra speed', () => {
    expect(socketSchemas['player:input'].safeParse(input).success).toBe(true);
    expect(socketSchemas['player:input'].safeParse({ ...input, position: { x: 9, y: 9 } }).success).toBe(false);
    expect(socketSchemas['player:input'].safeParse({ ...input, direction: { x: 5, y: 0 } }).success).toBe(false);
  });

  it('rejects empty and long radio messages', () => {
    const send = (content) => socketSchemas['radio:send'].safeParse({ requestId: 'r1', content }).success;
    expect(send('Found the generator')).toBe(true);
    expect(send('   ')).toBe(false);
    expect(send('a'.repeat(201))).toBe(false);
  });

  it('checks registration details', () => {
    const user = { username: 'explorer_1', email: 'A@Example.com', password: 'long-enough' };
    expect(registerSchema.parse(user).email).toBe('a@example.com');
    expect(registerSchema.safeParse({ ...user, password: 'é'.repeat(40) }).success).toBe(false);
    expect(registerSchema.safeParse({ ...user, username: 'a b' }).success).toBe(false);
  });
});
