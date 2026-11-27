// Loaded into each Vitest fork worker (see poolOptions.forks.execArgv in
// vitest.config.js). If the main Vitest process dies without tearing down its
// pool (for example when output is piped into `head` or `grep -m1`), orphaned
// workers otherwise spin in an error loop until they exhaust memory.
// SIGKILL, because Vitest intercepts process.exit() inside workers.
if (typeof process.send === "function") {
  const die = () => process.kill(process.pid, "SIGKILL");
  process.once("disconnect", die);
  setInterval(() => {
    if (process.ppid === 1) die();
  }, 1000).unref();
}
