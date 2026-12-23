# Signal Lost: REST API (v1)

Response shape: `{ ok: true, data }` or `{ ok: false, error: { code, message } }`

| Method and path | Body | Success |
|---|---|---|
| POST /api/auth/register | { username, email, password } | 201, user; sets cookie |
| POST /api/auth/login | { email, password } | 200, user; sets cookie |
| POST /api/auth/logout | none | 200 |
| GET /api/auth/me | none | 200, user |
| GET /api/results | none | 200, your past results |
| GET /api/results/:matchId | none | 200, only if you played it |
| GET /api/health | none | 200 |

- username: 3 to 20 letters, numbers or _; password: 8 to 72 characters (bcrypt limit is 72 bytes, so validate bytes)
- Passwords are stored as bcrypt hashes; session tokens are stored hashed
- Cookie: httpOnly, Secure in production, SameSite=Lax; lasts 7 days
- Login and register are rate limited
- Deployment: serve web and API under the same site, otherwise the Lax cookie is not sent (Chat 10)
- Rooms are managed only through Socket.IO

## Added in Chat 4
- Error codes: `ALREADY_EXISTS` (409, register), `SERVER_ERROR` (500), `FORBIDDEN` (403, wrong Origin).
- Login and register: 10 attempts per minute per IP (behind a proxy, set Express `trust proxy` in Chat 10).

## Added in Chat 8
- `GET /api/results`: `{ ok: true, data: [{ matchId, outcome, score, durationMs, createdAt, role }] }`, newest first, at most 50, only matches you played. Only finished missions are listed (abandoned matches have no result).
- `GET /api/results/:matchId`: the same fields plus `health`, `objectives` and `breakdown` (the same shapes as `game:ended`). If the match does not exist or you did not play it: 403 `FORBIDDEN` (the same answer for both).
- Both need the session cookie (401 `UNAUTHENTICATED`) and allow 30 requests per minute per user (429 `RATE_LIMITED`).
- `durationMs` is match time, not wall-clock time.

## Added in Chat 10
- `POST /api/auth/socket-ticket` (session cookie): `{ ok: true, data: { ticket } }`. One use, 30 s, 30 per minute. The socket may send it as `auth.ticket` instead of the cookie (web and server on different sites).
- `GET /api/health`: `{ status: 'up', database: 'up' }`, or 503 `SERVER_ERROR` when the database is down.
