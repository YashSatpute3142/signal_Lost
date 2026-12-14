# Database

Schema: `prisma/schema.prisma` (PostgreSQL, Prisma 6).

- `RoomMember` holds lobby role and ready status; `MatchPlayer` records the started match.
- `Session` stores hashed session tokens.
- Facility layouts are versioned JSON files; the database stores id, name and version.
- The two-player limit must be checked inside a transaction.
