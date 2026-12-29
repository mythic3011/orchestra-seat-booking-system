module.exports = {
  async up({ sequelize }) {
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(`
        CREATE TABLE app_sessions (
          sid text PRIMARY KEY, data jsonb, expires_at timestamptz NOT NULL
        );
        CREATE INDEX app_sessions_expiry ON app_sessions (expires_at);

        CREATE TABLE app_rate_limits (
          bucket text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
        );
        CREATE INDEX app_rate_limits_expiry ON app_rate_limits (expires_at);

        CREATE TABLE admin_mfa (
          user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          version uuid NOT NULL, secret text, last_counter bigint,
          recovery_codes text[] NOT NULL DEFAULT '{}'
        );

        CREATE TABLE security_audit_events (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          occurred_at timestamptz NOT NULL DEFAULT now(),
          actor_id uuid, subject_id uuid, action text NOT NULL,
          method text, route text, resource_id text, status integer
        );
        CREATE INDEX security_audit_by_actor ON security_audit_events (actor_id, occurred_at);
      `, { transaction });
    });
  },

  async down({ sequelize }) {
    await sequelize.query("DROP TABLE security_audit_events, admin_mfa, app_rate_limits, app_sessions");
  },
};
