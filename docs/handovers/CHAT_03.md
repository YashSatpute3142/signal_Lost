# Handover: Chat 3, Web client and renderer

## 1. Chat information
Status: built, waiting for final approval (section 7).

## 2. Work completed (in simple words)
1. Checked the old code first: lint clean, 33 of 33 tests.
2. Made the web app (React, Vite, Tailwind, Zustand, React Router).
3. Added menu, How to Play, Settings and a Test walk screen.
4. Drew tiles, objects and the Explorer with code (temporary art, final art in Chat 9).
5. Added keyboard input, 20-per-second movement smoothed on screen, camera, flashlight and fog.

## 3. Files
New: apps/web/ (package.json, vite.config.js, index.html, src/, tests/), this file.
Changed: package.json (`npm run dev`), eslint.config.js (JSX and browser globals), package-lock.json.
Deleted: none. packages/ and prisma/ unchanged.

## 4. How it works
`Walk.jsx` moves the player with game-core `movePlayer`, asks `getExplorerView` what is visible, and `render.js` draws only that view. In Chat 5 the view comes from the server instead.

## 5. Decisions (please approve)
- Sprint is Space, because the project plan reserves Shift for push-to-talk.
- Test walk only: the plain door starts OPEN, since door actions belong to Chat 6. The map file is unchanged.
- No explored-tile memory (Chat 6). No battery drain (Chat 8).

## 6. Testing
Run: `npm install`, `npm run lint`, `npm test`, `npm run dev`, then open http://localhost:5173.
Linux, Node 22: lint clean, 36 of 36 tests, production build succeeds, screenshots taken with no console errors, FPS counter showed 60 in headless Chromium.
Not run: your Windows PC, Node 24, frame rate on your laptop.
npm audit: 4 high findings (Prisma CLI, as before). Review in Chat 4.

## 7. Finished after the first build
- Smoother drawing (even scaling, camera locked to the Explorer) and soft, fading light in light.js. The smooth camera setting was removed.
- Owner approved the look. Owner ran the first build on Windows (36 of 36 tests, test walk works).
- Animated menu signal line, screen tests, lobby mockup (docs/mockups/lobby.html).
- Latest checks here (Linux): lint clean, 41 of 41 tests.
Open: owner approval of the menu line and lobby mockup; final run on Windows. Connection status stays "offline" until Chat 4 adds a server.

## 8. Next step
Chat 4 (backend, accounts, lobby), after the owner approves section 7. Review npm audit and allow-scripts warnings there.

## 9. Progress
Chat 3 built, waiting for final approval. Roadmap unchanged.
