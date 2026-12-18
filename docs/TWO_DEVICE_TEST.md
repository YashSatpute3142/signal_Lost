# Two-device test (temporary HTTPS tunnel)
It serves only the built web app (port 4173), not your source files. Anyone with the link can reach it while it is open. Do not put passwords or keys in the link.

Once: `winget install --id Cloudflare.cloudflared` then open a new PowerShell.

1. Stop the game. In `D:\python programs\signal-lost` run `npm run build -w @signal-lost/web`
2. Window A: `cloudflared tunnel --url http://localhost:4173` and copy the https://....trycloudflare.com link.
3. Window B (server), with your link:
   `$env:FRONTEND_URL="https://NAME.trycloudflare.com"; npm run dev:server`
4. Window C (web), link without https://
   `cd apps/web; $env:TUNNEL_HOST="NAME.trycloudflare.com"; npx vite preview --port 4173 --strictPort`
5. Open the link on both devices, with two different accounts. Use headphones.

Check: lobby, a message each way (Delivered), a signal each way, voice both ways, refresh one device (history returns).

Stop: press Ctrl+C in A, B and C, then close B and C so the temporary settings are forgotten.

No TURN server yet: voice may fail on mobile data or strict Wi-Fi, while radio and signals still work.
After stopping: `Remove-Item -Recurse apps\web\dist` (the temporary build).
