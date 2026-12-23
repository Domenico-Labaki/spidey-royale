import { neon } from '@neondatabase/serverless'
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null
let ready,
  cache = [],
  expires = 0,
  loading,
  revision = 0
const init = () =>
  (ready ??= sql`CREATE TABLE IF NOT EXISTS sr_scores (
 guest uuid primary key, name varchar(16) NOT NULL, wins integer NOT NULL DEFAULT 0,
 kills integer NOT NULL DEFAULT 0, played integer NOT NULL DEFAULT 0)`.catch(
    (e) => {
      ready = null
      throw e
    },
  ))
export async function record(players, winner) {
  if (!sql || players.length === 0) return
  await init()
  // A single statement atomically scores every guest, including those who
  // already returned to the menu after they were eliminated.
  const rows = players.map(({ guest, name, kills, id }) => ({
    guest,
    name,
    kills,
    wins: Number(id === winner),
  }))
  await sql`
 INSERT INTO sr_scores (guest,name,wins,kills,played)
 SELECT guest,name,wins,kills,1
 FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
 AS player(guest uuid,name text,kills integer,wins integer)
 WHERE true
 ON CONFLICT (guest) DO UPDATE SET name=excluded.name,wins=sr_scores.wins+excluded.wins,
 kills=sr_scores.kills+excluded.kills,played=sr_scores.played+1`
  revision++
  expires = 0
}
export async function leaders() {
  if (!sql) return null
  if (Date.now() < expires) return cache
  if (loading) return loading
  const version = revision
  loading = (async () => {
    await init()
    const result =
      await sql`SELECT name, wins, kills, played FROM sr_scores ORDER BY wins DESC, kills DESC, played ASC,name ASC LIMIT 20`
    if (version === revision) {
      cache = result
      expires = Date.now() + 120000
    }
    return result
  })().finally(() => {
    loading = null
  })
  return loading
}
