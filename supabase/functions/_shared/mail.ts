// Sending one email from an Edge Function (join-waitlist, academy-emails). No imports, so Jest can
// test it: the caller passes nodemailer's createTransport and, in tests, its own fetch.
// Env: BREVO_API_KEY (Brevo's HTTP API, the production target), else SMTP_HOST/PORT/USER/PASS
// (local: Mailpit).

export type Mail = { subject: string; text: string; html: string };

type Transport = { sendMail(message: Record<string, unknown>): Promise<unknown> };

export type MailDeps = {
  env(name: string): string;
  createTransport(options: Record<string, unknown>): Transport;
  fetch?: typeof fetch;
};

/** "Groo <hello@groo.app>" or "hello@groo.app" → name + email (for Brevo's API). */
export function parseFrom(from: string): { name?: string; email: string } | null {
  const m = from.trim().match(/^(?:"?([^"<]*?)"?\s*)?<([^\s<>@]+@[^\s<>@]+)>$/);
  if (m) return m[1] ? { name: m[1].trim(), email: m[2] } : { email: m[2] };
  return /^[^\s<>@]+@[^\s<>@]+$/.test(from.trim()) ? { email: from.trim() } : null;
}

/**
 * What may be logged about a failed send: the code and status only. A mail server's own message can
 * repeat the address.
 */
export function describeMailError(error: unknown): string {
  const e = (error ?? {}) as { message?: string; code?: string; command?: string; responseCode?: number };
  const brevo = /^brevo (\d{3})$/.exec(e.message ?? '');
  if (brevo) return `brevo ${brevo[1]}`;
  return [e.code, e.command, e.responseCode].filter(Boolean).join(' ') || 'no code';
}

export async function sendMail(deps: MailDeps, from: string, to: string, mail: Mail): Promise<void> {
  const env = (name: string) => deps.env(name);
  const brevoKey = env('BREVO_API_KEY');
  if (brevoKey) {
    const sender = parseFrom(from);
    if (!sender) throw new Error('SMTP_FROM is not a valid sender');
    const res = await (deps.fetch ?? fetch)('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text }),
    });
    if (!res.ok) throw new Error(`brevo ${res.status}`);
    return;
  }
  const port = Number(env('SMTP_PORT') || '587');
  const user = env('SMTP_USER');
  const transport = deps.createTransport({
    host: env('SMTP_HOST'),
    port,
    secure: port === 465,
    auth: user ? { user, pass: env('SMTP_PASS') } : undefined,
  });
  await transport.sendMail({ from, to, subject: mail.subject, text: mail.text, html: mail.html });
}
