// Runs in the app's Jest (deno is not installed on this PC). Everything outside is faked.
import { describeMailError, sendMail, type Mail } from '../_shared/mail';
import { classify, handle, type Claim, type Deps } from './handler';
import { buildEmail, isAddress, parseRequest, plainTyped, siteUrl, type Payment } from './logic';

const ID = '11111111-2222-3333-4444-555555555555';
const payment: Payment = {
  email: 'student@test.dev', name: 'Test Student', course: 'كورس تجريبي', amount_egp: 1500, coupon: null,
  reference: '123456789012', reason: null,
};
const SETTINGS: Record<string, string> = {
  ACADEMY_SITE_URL: 'https://academy.example/', ACADEMY_EMAIL_FROM: 'Academy <hello@academy.example>',
  ACADEMY_ADMIN_EMAIL: 'owner@academy.example', SMTP_HOST: 'mail',
};

function fake(over: Partial<Deps> = {}, settings: Record<string, string> = SETTINGS, claim?: Claim) {
  const calls = { late: [] as Promise<unknown>[], sent: [] as string[], failed: [] as string[], mails: [] as [string, string, Mail][], retry: [] as boolean[], logs: [] as string[] };
  const deps: Deps = {
    env: (n) => settings[n] ?? '',
    allowed: async () => 'student',
    claim: async (_id, _kind, retry) => (calls.retry.push(retry), claim ?? { status: 'claimed', claim: 'c1', payment }),
    sent: async (_id, kind) => (calls.sent.push(kind), true),
    failed: async (_id, kind, c, error) => (calls.failed.push(`${kind} ${c} ${error}`), true),
    send: async (from, to, mail) => void calls.mails.push([from, to, mail]),
    log: (m, d) => calls.logs.push(`${m} ${JSON.stringify(d)}`),
    later: (work) => void calls.late.push(work),
    ...over,
  };
  return { deps, calls };
}
const ask = (kind: string, deps: Deps, retry?: unknown) => handle({ paymentId: ID, kind, retry }, deps);

describe('parseRequest', () => {
  it('takes only a payment id, a known kind and a true retry flag', () => {
    expect(parseRequest({ paymentId: ID, kind: 'opened', to: 'x@y.z' })).toEqual({ paymentId: ID, kind: 'opened', retry: false });
    expect(parseRequest({ paymentId: ID, kind: 'opened', retry: true })?.retry).toBe(true);
    for (const retry of ['true', 1, {}]) expect(parseRequest({ paymentId: ID, kind: 'opened', retry })?.retry).toBe(false);
    for (const bad of [null, 'x', {}, { paymentId: ID }, { paymentId: 'x', kind: 'admin' }, { paymentId: ID, kind: 'other' }])
      expect(parseRequest(bad)).toBeNull();
  });
});

describe('who may ask', () => {
  it('refuses strangers, and students for the admin kinds, before anything is claimed', async () => {
    for (const [role, kind] of [['refused', 'received'], ['student', 'opened'], ['student', 'rejected']] as const) {
      const { deps, calls } = fake({ allowed: async () => role });
      expect((await ask(kind, deps)).status).toBe(403);
      expect(calls.retry).toEqual([]);
    }
  });
  it('tries a failed one again only when an admin asks for it on purpose', async () => {
    const student = fake();
    await ask('admin', student.deps, true);
    const admin = fake({ allowed: async () => 'admin' });
    await ask('opened', admin.deps);
    await ask('opened', admin.deps, true);
    expect([student.calls.retry, admin.calls.retry]).toEqual([[false], [false, true]]);
  });
  it('a broken check is a server error, not a refusal', async () => {
    expect((await ask('received', fake({ allowed: async () => 'error' }).deps)).status).toBe(500);
  });
});

describe('sending', () => {
  it('sends to the address from the database, marks it, and links to the set site', async () => {
    const { deps, calls } = fake();
    expect((await ask('received', deps)).body).toEqual({ status: 'sent' });
    const [from, to, mail] = calls.mails[0];
    expect([from, to]).toEqual([SETTINGS.ACADEMY_EMAIL_FROM, payment.email]);
    expect(mail.text).toContain('https://academy.example/checkout');
    expect(calls.sent).toEqual(['received']);
  });
  it('sends the new-payment email to the owner setting', async () => {
    const { deps, calls } = fake();
    await ask('admin', deps);
    expect(calls.mails[0][1]).toBe(SETTINGS.ACADEMY_ADMIN_EMAIL);
    expect(calls.mails[0][2].text).toContain('https://academy.example/admin/payments');
  });
  it('sends nothing when the claim says no', async () => {
    const cases: [Claim, number, string | undefined][] = [
      [{ status: 'sent' }, 200, 'sent'], [{ status: 'busy' }, 200, 'sending'], [{ status: 'failed', error: 'refused' }, 200, 'refused'],
      [{ status: 'failed', error: 'limited' }, 200, 'limited'], [{ status: 'wrong_state' }, 409, undefined], [{ status: 'not_found' }, 404, undefined],
    ];
    for (const [claim, status, said] of cases) {
      const { deps, calls } = fake({}, SETTINGS, claim);
      const answer = await ask('received', deps);
      expect([answer.status, answer.body.status]).toEqual([status, said]);
      expect(calls.mails).toEqual([]);
    }
    expect((await ask('received', fake({ claim: async () => null }).deps)).status).toBe(500);
  });
  it('records missing settings by name', async () => {
    for (const [name, kind] of [['ACADEMY_SITE_URL', 'received'], ['ACADEMY_EMAIL_FROM', 'received'], ['ACADEMY_ADMIN_EMAIL', 'admin'], ['SMTP_HOST', 'received']]) {
      const { deps, calls } = fake({}, { ...SETTINGS, [name]: '' });
      expect((await ask(kind, deps)).body).toEqual({ status: 'not_configured' });
      expect(calls.mails).toEqual([]);
      expect(calls.failed).toEqual([`${kind} c1 not_configured`]);
    }
  });
  it('a refusal is refused, silence is unconfirmed, and no address reaches the log', async () => {
    for (const [error, said] of [
      [new Error('brevo 401'), 'refused'], [new Error('brevo 503'), 'unconfirmed'], [new TypeError('fetch failed'), 'unconfirmed'],
      [Object.assign(new Error('550 no student@test.dev'), { responseCode: 550, command: 'RCPT TO' }), 'refused'],
      [Object.assign(new Error('connect'), { code: 'ESOCKET', command: 'CONN' }), 'refused'],
    ] as const) {
      const { deps, calls } = fake({ send: async () => { throw error; } });
      expect((await ask('received', deps)).body).toEqual({ status: said });
      expect(calls.sent).toEqual([]);
      expect(calls.failed).toEqual([`received c1 ${said}`]);
      expect(calls.logs.join()).not.toContain('@');
    }
  });
  it('gives up on a provider that never answers', async () => {
    const { deps, calls } = fake({ send: () => new Promise<void>(() => {}), sendTimeoutMs: 20 });
    expect((await ask('received', deps)).body).toEqual({ status: 'unconfirmed' });
    expect(calls.failed).toEqual(['received c1 unconfirmed']);
  });
  it('records a provider answer that comes after the caller was told "unconfirmed"', async () => {
    const cases: [Error | null, string[], string[]][] = [
      [null, ['received'], ['received c1 unconfirmed']],
      [new Error('brevo 400'), [], ['received c1 unconfirmed', 'received c1 refused']],
      [new Error('socket hang up'), [], ['received c1 unconfirmed']],
    ];
    for (const [late, sent, failed] of cases) {
      let finish = () => {};
      const { deps, calls } = fake({
        send: () => new Promise<void>((resolve, reject) => (finish = () => (late ? reject(late) : resolve()))),
        sendTimeoutMs: 10,
      });
      expect((await ask('received', deps)).body).toEqual({ status: 'unconfirmed' });
      expect([calls.sent, calls.late.length]).toEqual([[], 1]);
      finish();
      await calls.late[0];
      expect([calls.sent, calls.failed]).toEqual([sent, failed]);
    }
  });
  it('tries the "sent" note twice, then logs, and still says sent', async () => {
    let tries = 0;
    const once = fake({ sent: async () => ++tries > 1 });
    expect((await ask('received', once.deps)).body).toEqual({ status: 'sent' });
    expect([tries, once.calls.logs]).toEqual([2, []]);
    tries = 0;
    const never = fake({ sent: async () => (tries++, false) });
    expect((await ask('received', never.deps)).body).toEqual({ status: 'sent' });
    expect([tries, never.calls.failed, never.calls.logs.length]).toEqual([2, [], 1]);
  });
  it('an answer from the database that is not an address is not mailed', async () => {
    const { deps, calls } = fake({}, SETTINGS, { status: 'claimed', claim: 'c1', payment: { ...payment, email: 'a@b.c\r\nBcc: x@y.z' } });
    expect((await ask('received', deps)).body).toEqual({ status: 'refused' });
    expect(calls.mails).toEqual([]);
  });
});

describe('the words', () => {
  const nasty: Payment = {
    ...payment, name: '<b>منة</b>"\r\nBcc: x@y.z\u202e', reference: '12\u202e34<script>', coupon: '<i>',
    reason: '<img src=x>\nسطر تاني\u202e', course: 'a <b> c',
  };
  it('escapes everything, strips hidden characters and keeps subjects free of typed text', () => {
    for (const kind of ['received', 'admin', 'opened', 'rejected'] as const) {
      const mail = buildEmail(kind, nasty, 'https://academy.example');
      expect(mail.html).toContain('dir="rtl"');
      expect(mail.html).not.toMatch(/<img|<script|<i>|<b>|\u202e/);
      expect(mail.text).not.toContain('\u202e');
      expect(mail.subject).not.toMatch(/منة|Bcc|12|\n/);
      expect(mail.text.length).toBeGreaterThan(50);
    }
    const rejected = buildEmail('rejected', nasty, 'https://academy.example');
    expect(rejected.html).toContain('&lt;img src=x&gt;\nسطر تاني');
  });
  it('leaves out typed text that reads as a link', () => {
    for (const bad of ['www.evil.example', 'http://x', 'a@b', 'evil。example', 'x'.repeat(65)]) expect(plainTyped(bad)).toBe('');
    expect(plainTyped(' منة  Ali-2 ')).toBe('منة  Ali-2');
    const mail = buildEmail('received', { ...payment, name: 'go to evil.example', reference: 'evil.example/pay' }, 'https://academy.example');
    expect(mail.text + mail.html).not.toContain('evil');
  });
  it('says "your details", never that the money arrived', () => {
    const mail = buildEmail('received', payment, 'https://academy.example');
    expect(mail.subject).toContain('وصلتنا بيانات تحويلك');
    expect(mail.subject + mail.text + mail.html).not.toContain('وصلنا تحويلك');
  });
  it('the last alert before the cap says more may be waiting', () => {
    expect(buildEmail('admin', payment, 'https://academy.example').text).not.toContain('للحد الأقصى');
    expect(buildEmail('admin', { ...payment, more_waiting: true }, 'https://academy.example').text).toContain('للحد الأقصى');
  });
  it('carries no receipt and no signed link', () => {
    const mail = buildEmail('admin', payment, 'https://academy.example');
    expect(mail.html).not.toMatch(/<img|token=|storage/);
  });
  it('checks the site address and the recipient', () => {
    expect(siteUrl(' https://a.example/x/ ')).toBe('https://a.example/x');
    for (const bad of ['', 'a.example', 'javascript:alert(1)', 'https://u:p@a.example', 'https://a.example/?q=1']) expect(siteUrl(bad)).toBeNull();
    expect(isAddress('a+b@x.example')).toBe(true);
    for (const bad of ['', 'a', 'a@b c', 'a@b\nc', 'a@b,c@d', '<a@b>']) expect(isAddress(bad)).toBe(false);
  });
});

describe('classify', () => {
  it('never takes the message of a mail error into the log', () => {
    const error = Object.assign(new Error('for student@test.dev'), { code: 'EENVELOPE', command: 'RCPT TO', responseCode: 550 });
    expect(classify(error).detail).toBe('EENVELOPE RCPT TO 550');
    expect(describeMailError(error)).toBe('EENVELOPE RCPT TO 550');
    expect(describeMailError(new Error('student@test.dev refused'))).toBe('no code');
    expect(describeMailError(new Error('brevo 429'))).toBe('brevo 429');
  });
});

describe('shared sendMail', () => {
  const env = (s: Record<string, string>) => (n: string) => s[n] ?? '';
  const mail = { subject: 's', text: 't', html: '<p>h</p>' };
  const noSmtp = () => { throw new Error('not used'); };
  it('posts to Brevo when the key is set', async () => {
    const fetched = jest.fn(async () => ({ ok: true, status: 201 }) as Response);
    await sendMail({ env: env({ BREVO_API_KEY: 'k' }), createTransport: noSmtp, fetch: fetched as typeof fetch }, 'Groo <hi@x.example>', 'a@b.example', mail);
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(JSON.parse(init.body as string)).toEqual({ sender: { name: 'Groo', email: 'hi@x.example' }, to: [{ email: 'a@b.example' }], subject: 's', htmlContent: '<p>h</p>', textContent: 't' });
  });
  it('throws on a refusal and on a bad sender', async () => {
    const deps = { env: env({ BREVO_API_KEY: 'k' }), createTransport: noSmtp, fetch: (async () => ({ ok: false, status: 400 })) as unknown as typeof fetch };
    await expect(sendMail(deps, 'hi@x.example', 'a@b.example', mail)).rejects.toThrow('brevo 400');
    await expect(sendMail(deps, 'nonsense', 'a@b.example', mail)).rejects.toThrow('not a valid sender');
  });
  it('uses SMTP without the key', async () => {
    const sent: unknown[] = [];
    let options: Record<string, unknown> = {};
    await sendMail({ env: env({ SMTP_HOST: 'h', SMTP_PORT: '1025' }), createTransport: (o) => ((options = o), { sendMail: async (m) => sent.push(m) }) }, 'hi@x.example', 'a@b.example', mail);
    expect(options).toEqual({ host: 'h', port: 1025, secure: false, auth: undefined });
    expect(sent).toEqual([{ from: 'hi@x.example', to: 'a@b.example', ...mail }]);
  });
});
