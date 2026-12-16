// Deletes expired sign-in sessions and lobbies that never became a match. Runs at start, then every 10 minutes.
export function startCleanup(store, { everyMs = 10 * 60 * 1000, now = () => new Date(), log = console } = {}) {
  const run = async () => {
    try {
      const deleted = await store.deleteExpired(now());
      if (deleted.sessions || deleted.rooms) log.log(`Cleanup removed ${deleted.sessions} session(s) and ${deleted.rooms} room(s).`);
      return deleted;
    } catch (error) {
      log.error('Cleanup failed:', error);
      return null;
    }
  };
  const first = run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { run, first, stop: () => clearInterval(timer) };
}
