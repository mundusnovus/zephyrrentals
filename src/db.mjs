import pg from 'pg';

// Each entry runs once, in order, and is recorded in schema_migrations.
// Add new entries to the end; never edit one that has shipped.
const migrations = [
  {
    name: '001_accounts_lounge_journal',
    sql: `
      create table users (
        id bigserial primary key,
        email text not null,
        email_normalized text not null unique,
        name text not null,
        unit smallint check (unit between 1 and 3),
        role text not null default 'guest' check (role in ('guest', 'host')),
        password_hash text not null,
        marketing_opt_in boolean not null default false,
        marketing_opt_in_at timestamptz,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz
      );

      create table sessions (
        token_hash text primary key,
        user_id bigint not null references users (id) on delete cascade,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      );
      create index sessions_user_id on sessions (user_id);

      create table backup_codes (
        id bigserial primary key,
        user_id bigint not null references users (id) on delete cascade,
        code_hash text not null,
        used_at timestamptz,
        created_at timestamptz not null default now()
      );
      create index backup_codes_user_id on backup_codes (user_id);

      create table lounge_messages (
        id bigserial primary key,
        user_id bigint not null references users (id) on delete cascade,
        kind text not null default 'chat' check (kind in ('chat', 'heads-up', 'question', 'tip')),
        body text not null,
        created_at timestamptz not null default now(),
        deleted_at timestamptz
      );

      create table journal_editions (
        edition_date date primary key,
        status text not null check (status in ('generating', 'published', 'failed')),
        content jsonb,
        model text,
        usage jsonb,
        error text,
        attempts integer not null default 0,
        started_at timestamptz not null default now(),
        published_at timestamptz
      );

      create table daily_counters (
        day date not null,
        name text not null,
        count integer not null default 0,
        primary key (day, name)
      );
    `,
  },
];

// Postgres returns DATE as a JS Date by default, which shifts with the server's
// time zone. Edition dates are calendar days, so keep them as plain strings.
pg.types.setTypeParser(1082, (value) => value);
// BIGINT ids fit comfortably in a JS number for this site.
pg.types.setTypeParser(20, (value) => Number(value));

export function createDb(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
  pool.on('error', (error) => console.error('Database connection error:', error.message));

  const query = (text, params) => pool.query(text, params);

  /** Runs `work` inside a transaction, rolling back if it throws. */
  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('begin');
      const result = await work((text, params) => client.query(text, params));
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  /** Brings the schema up to date. The advisory lock makes concurrent starts safe. */
  async function migrate() {
    await transaction(async (run) => {
      await run('select pg_advisory_xact_lock(7858001)');
      await run(
        'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())',
      );
      const applied = new Set(
        (await run('select name from schema_migrations')).rows.map((row) => row.name),
      );
      for (const migration of migrations) {
        if (applied.has(migration.name)) continue;
        await run(migration.sql);
        await run('insert into schema_migrations (name) values ($1)', [migration.name]);
        console.log('Applied database migration ' + migration.name);
      }
    });
  }

  return { query, transaction, migrate, close: () => pool.end() };
}
