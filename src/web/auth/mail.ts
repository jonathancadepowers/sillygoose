import { config } from "../../config.js";

// Sending email, through Resend's HTTP API. With no API key (a local copy,
// the tests) nothing is sent: the message is printed to the server's log,
// which is also how a sign-in link is picked up when working locally.

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(mail: Mail): Promise<void> {
  if (!config.RESEND_API_KEY) {
    console.log(`[mail] not sent (no RESEND_API_KEY). To: ${mail.to}\n  Subject: ${mail.subject}\n  ${mail.text.replace(/\n/g, "\n  ")}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${config.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: config.EMAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
