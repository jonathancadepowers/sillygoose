// Hides everything on the hidden-for-everyone list (src/web/admin.ts) for every account
// that exists. Entries added before "Hide for everyone" took effect at once were hidden
// only for visitors and for accounts made afterwards; this brings the older accounts level.
// Only adds: a thing someone already has hidden is left as it is, and nothing is shown again.
// Safe to run more than once.
//   locally:     npx tsx src/worker/hide-for-all.ts [--dry]
//   production:  node dist/worker/hide-for-all.js [--dry]
// --dry: only says what it would do.
import { sql } from "drizzle-orm";
import { db, pool } from "../db/client.js";

const dry = process.argv.includes("--dry");
const one = async <T>(q: ReturnType<typeof sql>): Promise<T> => ((await db.execute(q)) as unknown as { rows: T[] }).rows[0]!;

const { entries, accounts } = await one<{ entries: number; accounts: number }>(sql`select (select count(*)::int from default_hidden where active) as entries, (select count(*)::int from users) as accounts`);
const { missing } = await one<{ missing: number }>(sql`
  select count(*)::int as missing
  from default_hidden d cross join users u
  where d.active and not exists (select 1 from hidden_entities h where h.user_id = u.id and h.entity_id = d.entity_id)`);
console.log(`[hide-for-all] ${entries} things on the list, ${accounts} accounts: ${missing} hides missing`);
if (!dry && missing > 0) {
  const made = await db.execute(sql`
    insert into hidden_entities (user_id, entity_id)
    select u.id, d.entity_id from default_hidden d cross join users u where d.active
    on conflict do nothing`);
  await db.execute(sql`update default_hidden set pushed_at = now() where active`);
  console.log(`[hide-for-all] added ${made.rowCount ?? 0} hides`);
} else if (dry) console.log("[hide-for-all] dry run: nothing changed");
await pool.end();
process.exit(0);
