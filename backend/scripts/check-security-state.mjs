import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

assert.equal(process.env.NODE_ENV, "test");
assert.match(process.env.DB_NAME || "", /^orchestra_inventory_test_[a-z0-9_]+$/);
assert.equal(process.env.ORCHESTRA_TEST_DATABASE_RESET, process.env.DB_NAME);
const require = createRequire(import.meta.url);
const { default: sequelize } = await import("../src/config/database.js");
const { PostgresSessionStore, PostgresRateStore, pruneSecurityState } = await import("../src/config/securityStore.js");
const exec = promisify(execFile);
const session = (label) => ({ cookie: { expires: new Date(Date.now() + 60_000) }, fixture: label });
const call = (store, method, ...args) => new Promise((resolve, reject) => {
  store[method](...args, (error, value) => error ? reject(error) : resolve(value));
});

try {
  // A fresh database must be migratable; do not substitute model sync here.
  assert.equal((await sequelize.query("SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'"))[0][0].count, 0);
  const result = await exec(process.execPath, [require.resolve("sequelize-cli/lib/sequelize"), "db:migrate", "--env", "production"], {
    cwd: fileURLToPath(new URL("../", import.meta.url)),
    env: { ...process.env, NODE_ENV: "production" },
  });
  assert.ok(result.stdout.includes("migrated"));
  const first = new PostgresSessionStore();
  const second = new PostgresSessionStore();
  await call(first, "set", "fixture-session", session("first"));
  assert.equal((await call(second, "get", "fixture-session")).fixture, "first");
  await call(first, "destroy", "fixture-session");
  await call(second, "set", "fixture-session", session("late-write"));
  await call(second, "touch", "fixture-session", session("late-touch"));
  assert.equal(await call(first, "get", "fixture-session"), null);
  await call(first, "destroy", "unknown-session");
  await call(second, "set", "unknown-session", session("late-insert"));
  assert.equal(await call(first, "get", "unknown-session"), null);
  await call(first, "set", "expired-session", { cookie: { expires: new Date(0) } });
  assert.equal(await call(second, "get", "expired-session"), null);

  const a = new PostgresRateStore();
  const b = new PostgresRateStore();
  a.init({ windowMs: 60_000 }); b.init({ windowMs: 60_000 });
  const key = a.key("fixture", "fixture-subject");
  assert.ok(!key.includes("fixture-subject"));
  const hits = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).increment(key)));
  assert.deepEqual(hits.map((hit) => hit.totalHits).sort((x, y) => x - y), Array.from({ length: 20 }, (_, i) => i + 1));
  await a.decrement(key);
  assert.equal((await b.increment(key)).totalHits, 20);
  await a.resetKey(key);
  assert.equal((await b.increment(key)).totalHits, 1);
  await pruneSecurityState();
  assert.equal((await sequelize.query("SELECT count(*)::int AS count FROM app_sessions WHERE expires_at <= now()"))[0][0].count, 0);
  console.log("PostgreSQL security state checks passed: fresh migrations, cross-instance sessions, revocation/late writes, expiry, atomic shared rate limits, and pruning.");
} catch (error) {
  console.error("CHECK_FAILURE", error.name, error.message);
  if (error.stderr) {
    const detail = error.stderr.split("\n").find((line) => line.startsWith("ERROR:"));
    if (detail) console.error(detail);
  }
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
