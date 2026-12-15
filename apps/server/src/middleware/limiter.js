export function createLimiter(now = Date.now) {
  const hits = new Map();
  return (key, { max, windowMs }) => {
    if (hits.size > 10000) hits.clear();
    const recent = (hits.get(key) ?? []).filter((t) => now() - t < windowMs);
    const allowed = recent.length < max;
    if (allowed) recent.push(now());
    hits.set(key, recent);
    return allowed;
  };
}
