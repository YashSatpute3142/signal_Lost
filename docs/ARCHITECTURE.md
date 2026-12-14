# Architecture

- `apps/web`: React + Vite, Canvas 2D, Tailwind, Zustand
- `apps/server`: Node.js, Express, Socket.IO, Prisma
- `packages/shared`: enums, constants, event names, validation
- `packages/game-core`: pure game rules

## Rules
- The server owns all game state. Clients send commands only.
- Each role gets its own payload. Real maps stay in `apps/server/src/game/maps/`.
- Active match state is in server memory; meaningful events and results go to PostgreSQL.
- ES modules only. Redis only when more than one server is needed.
