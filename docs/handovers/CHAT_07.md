# Chat 7: Radio and communication (17 December 2026)

## Built
- Radio text with Sending / Sent / Delivered / Failed; last 50 messages and signals restored on reconnect.
- Emergency signals limited by role on the server.
- WebRTC voice (push-to-talk on Shift, mute); audio never passes through the server.
- Weak signal: 2 s text delay and static. Critical: 5 s delay, voice off.

## Contracts
See docs/SOCKET_EVENTS.md, "Match behaviour (Chat 7)". No database migration.
Voice events: 100 per 10 s per user; other events: 30 per 10 s.

## Environment
STUN_SERVER_URL (default Google), TURN_SERVER_URL / TURN_USERNAME / TURN_CREDENTIAL (blank),
RADIO_TEST_SIGNAL (WEAK or CRITICAL; ignored in production), FRONTEND_URL and TUNNEL_HOST (set only for the tunnel test).

## Test results
- Linux copy: lint clean, 93 passed, 4 database tests skipped.
- Voice connected between two local browsers with a fake microphone. On the first run one side still showed Waiting; three later runs connected. Cause unknown.
- Tunnel host setting checked locally; the real tunnel was not run here.

## Open (carry into Chat 8)
- [x] Screens approved and radio, signals and voice checked by hand on the owner's PC (18 December 2026; details not reported)
- [ ] `npm run test:db` on MySQL80
- [ ] Real audio and two-device test (docs/TWO_DEVICE_TEST.md)
- [ ] Commit and tag chat-07-done (Chat 7 committed with the two items above still open)

## Limitations
- No TURN until Chat 10, so voice may fail on restrictive networks.
- Delayed messages still waiting are only released while the server keeps running.
- Signal stays Normal in play until Chat 8 changes it.
