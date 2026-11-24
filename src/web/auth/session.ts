import { createHash, randomBytes } from "node:crypto";
import { giveDefaults } from "../admin.js";
import { and, eq, gt } from "drizzle-orm";
import { db } from "../../db/client.js";
import { sessions, userLogins, users, type LoginProvider } from "../../db/schema.js";
import { SignInRefused } from "./shared.js";

// Accounts and signed-in browsers.
//
// Signing in, by whatever means, ends in signIn() below: it is given who the
// provider says the person is and their (verified) email address, and
// answers with the account. A browser is then kept signed in by a cookie
// holding a random token; the database keeps only the token's hash.

// The person looking at the page, if they are signed in.
// `admin`: may open /admin.
export type Viewer = { id: string; email: string; username: string; admin: boolean; previewShut?: boolean; displayName?: string | null };

export const SESSION_COOKIE = "sg_session";
export const SESSION_SECONDS = 60 * 24 * 60 * 60; // sixty days

const hashOf = (token: string): string => createHash("sha256").update(token).digest("hex");

// Finds the account for a sign-in, making it (or adding this way of signing
// in to it) when needed:
//   - this provider has signed this person in before: that account
//   - no, but an account has this email address: that account, which gains
//     this way of signing in (so one person, one account, however they come)
//   - neither: a new account, whose username is the address
// The address is needed only the first time: a provider that has signed
// this person in before is recognised by its own id for them.
export async function signIn(who: { provider: LoginProvider; subject: string; email: string | null }): Promise<string> {
  const known = await db.query.userLogins.findFirst({ where: and(eq(userLogins.provider, who.provider), eq(userLogins.subject, who.subject)) });
  if (known) {
    await db.update(userLogins).set({ lastUsedAt: new Date() }).where(eq(userLogins.id, known.id));
    return known.userId;
  }
  const email = who.email?.trim().toLowerCase();
  if (!email) throw new SignInRefused("No email address came with that sign-in, so an account could not be made for it.");
  // Two sign-ins at the same moment may both try to make the account: the
  // second insert does nothing, and the row is read back either way.
  const made = await db.insert(users).values({ email, username: email }).onConflictDoNothing().returning({ id: users.id });
  const user = await db.query.users.findFirst({ where: eq(users.email, email) });
  if (!user) throw new Error("account could not be made");
  // A new account starts with the site's default hide list (see /admin).
  if (made.length) await giveDefaults(user.id).catch((err) => console.warn("[admin] default hide list not given:", err));
  await db.insert(userLogins).values({ userId: user.id, provider: who.provider, subject: who.subject }).onConflictDoNothing();
  return user.id;
}

// Signs a browser in: returns the token for its cookie.
export async function startSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({ userId, tokenHash: hashOf(token), expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000) });
  return token;
}

export async function endSession(token: string | undefined): Promise<void> {
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, hashOf(token)));
}

// Who a cookie's token belongs to. No cookie, no query.
export async function viewerOf(token: string | undefined): Promise<Viewer | null> {
  if (!token) return null;
  const [row] = await db
    .select({ id: users.id, email: users.email, username: users.username, admin: users.isAdmin, shutAt: users.previewShutAt, displayName: users.displayName })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashOf(token)), gt(sessions.expiresAt, new Date())));
  if (!row) return null;
  const { shutAt, ...viewer } = row;
  return { ...viewer, previewShut: shutAt != null };
}
