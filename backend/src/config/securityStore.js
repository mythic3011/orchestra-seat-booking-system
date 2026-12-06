import { createHash, createHmac } from "node:crypto";
import session from "express-session";
import { QueryTypes } from "sequelize";
import sequelize from "./database.js";

export const SESSION_LIFETIME = 24 * 60 * 60 * 1000;
const sessionKey = (id) => createHash("sha256").update(id).digest("hex");
const sessionExpiry = (data) => data.cookie.expires ?? new Date(Date.now() + SESSION_LIFETIME);
const reply = (promise, callback = () => {}) => promise.then(
  (value) => callback(null, value), (error) => callback(error),
);

export class PostgresSessionStore extends session.Store {
  get(id, callback) {
    reply(sequelize.query(
      "SELECT data FROM app_sessions WHERE sid = $1 AND expires_at > now()",
      { bind: [sessionKey(id)], type: QueryTypes.SELECT, plain: true },
    ).then((row) => row?.data ?? null), callback);
  }

  set(id, data, callback) {
    reply(sequelize.query(`
      INSERT INTO app_sessions (sid, data, expires_at) VALUES ($1, $2, $3)
      ON CONFLICT (sid) DO UPDATE
      SET data = EXCLUDED.data, expires_at = EXCLUDED.expires_at
      WHERE app_sessions.data IS NOT NULL AND app_sessions.expires_at > now()
    `, { bind: [sessionKey(id), JSON.stringify(data), sessionExpiry(data)] }), callback);
  }

  touch(id, data, callback) {
    reply(sequelize.query(`
      UPDATE app_sessions SET expires_at = GREATEST(expires_at, $2::timestamptz)
      WHERE sid = $1 AND data IS NOT NULL AND expires_at > now()
    `, { bind: [sessionKey(id), sessionExpiry(data)] }), callback);
  }

  destroy(id, callback) {
    // A late write from a concurrent request must never restore a revoked session.
    reply(sequelize.query(`
      INSERT INTO app_sessions (sid, expires_at) VALUES ($1, $2)
      ON CONFLICT (sid) DO UPDATE SET data = NULL,
        expires_at = GREATEST(app_sessions.expires_at, EXCLUDED.expires_at)
    `, { bind: [sessionKey(id), new Date(Date.now() + SESSION_LIFETIME)] }), callback);
  }
}

export class PostgresRateStore {
  init({ windowMs }) {
    this.windowMs = windowMs;
  }

  key(namespace, subject) {
    const end = (Math.floor(Date.now() / this.windowMs) + 1) * this.windowMs;
    const digest = createHmac("sha256", process.env.SESSION_SECRET).update(subject).digest("hex");
    return `${namespace}:${end}:${digest}`;
  }

  async increment(key) {
    const resetTime = new Date(Number(key.split(":")[1]));
    const row = await sequelize.query(`
      INSERT INTO app_rate_limits (bucket, hits, expires_at) VALUES ($1, 1, $2)
      ON CONFLICT (bucket) DO UPDATE SET hits = app_rate_limits.hits + 1
      RETURNING hits
    `, { bind: [key, resetTime], type: QueryTypes.SELECT, plain: true });
    return { totalHits: row.hits, resetTime };
  }

  async decrement(key) {
    await sequelize.query(
      "UPDATE app_rate_limits SET hits = GREATEST(hits - 1, 0) WHERE bucket = $1",
      { bind: [key] },
    );
  }

  async resetKey(key) {
    await sequelize.query("DELETE FROM app_rate_limits WHERE bucket = $1", { bind: [key] });
  }
}

export async function pruneSecurityState() {
  await sequelize.query(`
    DELETE FROM app_sessions WHERE sid IN (
      SELECT sid FROM app_sessions WHERE expires_at <= now()
      ORDER BY expires_at, sid LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
    DELETE FROM app_rate_limits WHERE bucket IN (
      SELECT bucket FROM app_rate_limits WHERE expires_at <= now()
      ORDER BY expires_at, bucket LIMIT 5000 FOR UPDATE SKIP LOCKED
    );
  `);
}
