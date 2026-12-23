import { z } from 'zod';
import { Difficulty, PlayerRole, SignalType } from '../enums/index.js';
import { RADIO } from '../constants/index.js';

const id = z.string().min(1).max(64);
const request = (shape = {}) => z.strictObject({ requestId: id, ...shape });
const role = z.enum(Object.values(PlayerRole));
const axis = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
const sdp = z.string().min(1).max(20000);

export const socketSchemas = Object.freeze({
  'room:create': request({ preferredRole: role.optional() }),
  'room:join': request({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6}$/) }),
  'room:leave': request(),
  'room:select-difficulty': request({ difficulty: z.enum(Object.values(Difficulty)) }),
  'player:select-role': request({ role }),
  'player:ready': request({ ready: z.boolean() }),
  'game:start': request(),
  'player:input': z.strictObject({
    sequence: z.int().nonnegative(),
    direction: z.strictObject({ x: axis, y: axis }),
    sprint: z.boolean(),
  }),
  'player:flashlight': request({ on: z.boolean() }),
  'interaction:request': request({ objectId: id }),
  'interaction:cancel': request(),
  'door:unlock-request': request({ doorId: id }),
  'door:unlock': request({ doorId: id }),
  'terminal:approve': request({ terminalId: id }),
  'camera:request': request({ cameraId: id }),
  'radio:send': request({ content: z.string().trim().min(1).max(RADIO.MAX_LENGTH) }),
  'radio:ack': request({ messageId: id }),
  'signal:send': request({ type: z.enum(Object.values(SignalType)) }),
  'voice:join': request(),
  'voice:leave': request(),
  'voice:offer': request({ sdp }),
  'voice:answer': request({ sdp }),
  'voice:ice-candidate': request({
    candidate: z.strictObject({
      candidate: z.string().max(2000),
      sdpMid: z.string().nullable().optional(),
      sdpMLineIndex: z.int().nullable().optional(),
      usernameFragment: z.string().nullable().optional(),
    }),
  }),
  'session:resume': request({ matchId: id }),
});

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z
  .string()
  .min(8)
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password is too long');

export const registerSchema = z.strictObject({
  username: z.string().regex(/^[A-Za-z0-9_]{3,20}$/),
  email,
  password,
});

export const loginSchema = z.strictObject({ email, password });
