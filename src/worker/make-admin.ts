// Makes an account an administrator (or, with "off", stops it being one).
// An administrator may open /admin and change the site's settings.
//   locally:     npx tsx src/worker/make-admin.ts <email> [off]
//   production:  node dist/worker/make-admin.js <email> [off]
import { eq } from "drizzle-orm";
import { db, pool } from "../db/client.js";
import { users } from "../db/schema.js";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Give the account's email address.");
const on = process.argv[3] !== "off";
const done = await db.update(users).set({ isAdmin: on }).where(eq(users.email, email)).returning({ id: users.id });
console.log(done.length ? `[admin] that account is ${on ? "now" : "no longer"} an administrator` : "[admin] no account has that address");
await pool.end();
