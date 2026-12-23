// Voice servers. With Cloudflare keys, every voice join gets a short-lived TURN password.
export function createIceSource({ stun, turnUrl, turnUser, turnPassword, keyId, apiToken, request = fetch }) {
  const fixed = [{ urls: stun }];
  if (turnUrl) fixed.push({ urls: turnUrl, username: turnUser, credential: turnPassword });
  if (!keyId || !apiToken) return async () => fixed;
  return async () => {
    try {
      const res = await request(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: 3600 }),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const { iceServers } = await res.json();
      // Browsers block port 53, so those addresses are left out.
      return [iceServers].flat().map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }));
    } catch (error) {
      console.error('TURN passwords unavailable:', error.message);
      return fixed; // voice can still work on friendly networks
    }
  };
}
