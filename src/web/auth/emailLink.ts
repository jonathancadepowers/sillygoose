import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { signInLinks } from "../../db/schema.js";
import { config } from "../../config.js";
import type { Mail } from "./mail.js";

// Sign in by email, with no password: the visitor gives an address and is
// sent a link that signs them in. Opening the link proves the address is
// theirs, so there is nothing to verify separately and nothing to reset.
// (The design, and the defences below, follow what CineBrats does.)
//
// A form that sends email to any address a stranger types is a gift to
// spammers, who use such forms to bury a victim's inbox. So:
//   - a link is sent only so often: to one address, from one network, and
//     by the whole site, each counted over the last hour
//   - a request over a limit is answered exactly like one that worked, so
//     nothing is learned by probing
//   - the route itself (routes/auth.tsx) answers only the page's own
//     script, and ignores anything that fills in a hidden field no person
//     can see

export const LINK_MINUTES = 60;
const HOUR_MS = 60 * 60 * 1000;
export const LINK_LIMITS = { perEmail: 5, perNetwork: 10, site: 15 };

const hashOf = (token: string): string => createHash("sha256").update(token).digest("hex");

export function validEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[^\s@<>"',;:\\.]{2,}$/.test(email);
}

// The part of the internet an address belongs to: the first three numbers
// of an IPv4 address (its /24), the first three groups of an IPv6 one (its
// /48). A bot that hops between neighbouring addresses stays in one network.
export function networkOf(ip: string): string | null {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (!ip.includes(":")) return null;
  // Fill out the "::" so the groups can be counted.
  const [head = "", tail] = ip.toLowerCase().split("::");
  const first = head ? head.split(":") : [];
  const last = tail ? tail.split(":") : [];
  const groups = tail === undefined ? first : [...first, ...Array(Math.max(0, 8 - first.length - last.length)).fill("0"), ...last];
  if (groups.length !== 8) return null;
  return `${groups.slice(0, 3).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/48`;
}

// The network as a key that cannot be turned back into addresses.
export function networkKey(ip: string | null): string | null {
  const network = ip && networkOf(ip);
  return network ? createHmac("sha256", config.DATABASE_URL).update(network).digest("hex").slice(0, 32) : null;
}

// Which limit, if any, says no to one more link.
export function overLimit(sent: { toEmail: number; fromNetwork: number; bySite: number }, limits = LINK_LIMITS): "email" | "network" | "site" | null {
  if (sent.toEmail >= limits.perEmail) return "email";
  if (sent.fromNetwork >= limits.perNetwork) return "network";
  if (sent.bySite >= limits.site) return "site";
  return null;
}

// Makes a link for an address, unless a limit says no (then null, and the
// caller says nothing of it). Returns the token that goes in the email.
export async function issueLink(asked: { email: string; next: string; network: string | null }): Promise<string | null> {
  const since = new Date(Date.now() - HOUR_MS);
  const [row] = await db
    .select({
      toEmail: sql<number>`count(*) filter (where ${signInLinks.email} = ${asked.email})`,
      fromNetwork: sql<number>`count(*) filter (where ${signInLinks.network} = ${asked.network ?? ""})`,
      bySite: count(),
    })
    .from(signInLinks)
    .where(gt(signInLinks.createdAt, since));
  const over = overLimit({ toEmail: Number(row?.toEmail ?? 0), fromNetwork: asked.network ? Number(row?.fromNetwork ?? 0) : 0, bySite: Number(row?.bySite ?? 0) });
  if (over) {
    // The site-wide limit being reached is worth a line in the log: it means a rush, or an attack.
    console.warn(`[auth] sign-in link not sent: ${over} limit reached`);
    return null;
  }
  const token = randomBytes(32).toString("base64url");
  await db.insert(signInLinks).values({ email: asked.email, tokenHash: hashOf(token), next: asked.next, network: asked.network });
  return token;
}

const live = (token: string) => and(eq(signInLinks.tokenHash, hashOf(token)), isNull(signInLinks.usedAt), gt(signInLinks.createdAt, new Date(Date.now() - LINK_MINUTES * 60 * 1000)));

// Is this link still good? Looking does not use it up: mail scanners open
// every link in a message before its reader does, so only the button on the
// page the link leads to (a POST) may spend it.
export async function peekLink(token: string): Promise<boolean> {
  const [row] = await db.select({ id: signInLinks.id }).from(signInLinks).where(live(token));
  return !!row;
}

// Spends the link, once: of two presses at the same moment only one gets it.
export async function consumeLink(token: string): Promise<{ email: string; next: string } | null> {
  const [row] = await db.update(signInLinks).set({ usedAt: new Date() }).where(live(token)).returning({ email: signInLinks.email, next: signInLinks.next });
  return row ?? null;
}

// The email that carries the link.
export function linkMail(to: string, link: string): Mail {
  const text = `Click below to sign in to Silly Goose. The link works once and expires in 1 hour:\n\n${link}\n\nIf you did not ask for this, you can ignore this email.\n\nSilly Goose`;
  const html = `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#f3f0ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f1f1f">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border-radius:6px">
<tr><td style="padding:28px 28px 8px;font-size:13px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase">Silly Goose</td></tr>
<tr><td style="padding:0 28px;font-size:16px;line-height:1.5">Click the button to sign in. The link works once and expires in 1 hour.</td></tr>
<tr><td style="padding:22px 28px"><a href="${link}" style="display:inline-block;padding:12px 20px;border-radius:4px;background:#2a2826;color:#f3f0ea;font-size:15px;font-weight:700;text-decoration:none">Sign in to Silly Goose</a></td></tr>
<tr><td style="padding:0 28px 8px;font-size:13px;line-height:1.5;color:#6b665c">Or paste this link into your browser:<br><a href="${link}" style="color:#6b665c;word-break:break-all">${link}</a></td></tr>
<tr><td style="padding:12px 28px 28px;font-size:13px;line-height:1.5;color:#6b665c">If you did not ask for this, you can ignore this email.</td></tr>
</table></td></tr></table></body></html>`;
  return { to, subject: "Your Silly Goose sign-in link", text, html };
}
