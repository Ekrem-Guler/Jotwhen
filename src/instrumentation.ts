export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { dailyBackup } = await import("@/lib/backup");
  const check = () => void dailyBackup().catch(error => console.error("Daily backup:", error));
  // Soon after starting, for computers that are never on for long, then often
  // enough to notice a new day after sleep.
  setTimeout(check, 60_000).unref();
  setInterval(check, 15 * 60_000).unref();
}
