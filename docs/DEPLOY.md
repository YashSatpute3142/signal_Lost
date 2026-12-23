# Put Signal Lost online (free plans)
Never paste passwords or keys into chat or Git.

1. **GitHub:** make a private repository and push (commands in CHAT_10.md).
2. **Aiven** (database): create a free MySQL service. Note host, port, user, password, database. Download the CA certificate as `ca.pem`.
3. **Cloudflare** (voice relay): Realtime > TURN > create a key. Note the Key ID and API token.
4. **Render** (backend): New > Web Service > your repository, runtime Docker, instance type Free, health check path `/api/health`.
   - Secret File: name `ca.pem`, paste the certificate.
   - Environment:
     - `DATABASE_URL` = `mysql://USER:PASSWORD@HOST:PORT/DATABASE?sslaccept=strict&sslcert=/etc/secrets/ca.pem`
     - `SESSION_SECRET` = 32+ random characters
     - `FRONTEND_URL` = your Vercel address, no `/` at the end (fill in after step 5)
     - `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`
     - `TRUST_PROXY` = `2`
5. **Vercel** (frontend): in `vercel.json` replace `RENDER-NAME` with your Render name, commit, push. Import the repository (root folder stays the repository root). Add `VITE_SERVER_URL` = `https://RENDER-NAME.onrender.com`. Deploy.
6. Put the Vercel address into Render's `FRONTEND_URL` and redeploy.

## Check
- `https://YOUR-APP.vercel.app/api/health` shows database up.
- Two devices, one on mobile data: lobby, radio, voice, refresh.
- Login limit: enter a wrong password 11 times on the laptop, then sign in on the phone (mobile data). The phone must not be blocked. If it is, change `TRUST_PROXY`.
- Browser test against the live site: `$env:E2E_URL="https://YOUR-APP.vercel.app"; npm run test:e2e` (creates two test accounts).

The free Render server sleeps when idle: open the site a minute before playing.
