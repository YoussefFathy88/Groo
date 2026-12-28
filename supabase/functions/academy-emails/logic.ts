// Pure helpers for academy-emails (no runtime dependencies, so the same file runs in Deno and in
// the app's Jest). The words of the four emails, and what is safe to put in them.

import type { Mail } from '../_shared/mail.ts';

export const KINDS = ['received', 'admin', 'opened', 'rejected'] as const;
export type Kind = (typeof KINDS)[number];

/** What the database hands over after a claim. */
export type Payment = {
  email: string | null;
  name: string | null;
  course: string | null;
  amount_egp: number;
  coupon: string | null;
  reference: string;
  reason: string | null;
  /** New-payment email only: the hourly or daily cap is reached with this one. */
  more_waiting?: boolean;
};

/** `retry` = somebody pressed "send again". Only an admin's counts (see handler.ts). */
export function parseRequest(body: unknown): { paymentId: string; kind: Kind; retry: boolean } | null {
  if (!body || typeof body !== 'object') return null;
  const { paymentId, kind, retry } = body as Record<string, unknown>;
  if (typeof paymentId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(paymentId)) return null;
  const known = KINDS.find((k) => k === kind);
  return known ? { paymentId, kind: known, retry: retry === true } : null;
}

// Characters that are not seen but change how text reads: direction marks and overrides,
// zero-width ones, control characters.
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}]/gu;

/** One line, nothing hidden: safe next to other text. */
export const stripHidden = (text: string) => text.replace(/[\t\n\r\u2028\u2029]+/g, ' ').replace(HIDDEN, '').trim();

/**
 * A name or reference the student typed, or '' when it could read as a link or an address: anybody
 * can sign up with somebody else's email, so our mail must not carry their link to that inbox.
 */
export function plainTyped(value: string | null | undefined, max = 64): string {
  const text = stripHidden(value ?? '');
  return text.length <= max && !/[./\\:@<>\uff0e\u3002\uff0f]/.test(text) ? text : '';
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The site address from the function setting, without a trailing slash; null when unusable. */
export function siteUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/** A recipient we may hand to the mail server: one address, nothing that could add a header. */
export const isAddress = (value: string) => value.length <= 254 && /^[^\s<>(),;:"\\@]+@[^\s<>(),;:"\\@]+$/.test(value);

/** Keeps a typed piece from turning the direction of the sentence around it (plain text). */
const isolate = (s: string) => `\u2068${s}\u2069`;

type Line = { label: string; value: string; ltr?: boolean };
type Body = { subject: string; title: string; paragraphs: string[]; lines: Line[]; quote?: { label: string; text: string }; button: string; path: string; note?: string };

function content(kind: Kind, p: Payment): Body {
  const amount = `${p.amount_egp} جنيه`;
  const course = stripHidden(p.course ?? '') || 'الكورس';
  const reference = plainTyped(p.reference);
  const referenceLine: Line[] = reference ? [{ label: 'رقم العملية', value: reference, ltr: true }] : [];
  const lines: Line[] = [{ label: 'المبلغ', value: amount }, ...referenceLine];
  switch (kind) {
    case 'received':
      return {
        // "Your details", never "your money": nobody has checked the bank yet.
        subject: 'وصلتنا بيانات تحويلك، وبنراجعها دلوقتي',
        title: 'وصلتنا بيانات تحويلك',
        paragraphs: [`استلمنا بيانات التحويل لكورس «${course}». هنراجعه ونبعتلك أول ما الكورس يتفتح.`],
        lines,
        button: 'تابع حالة التحويل',
        path: '/checkout',
        note: 'مش محتاج تحوّل تاني.',
      };
    case 'opened':
      return {
        subject: 'الكورس اتفتح، يلا نبدأ',
        title: 'الكورس اتفتح',
        paragraphs: [`راجعنا تحويلك وفتحنا لك كورس «${course}». ادخل بنفس الإيميل وابدأ.`],
        lines,
        button: 'ابدأ الكورس',
        path: '/course',
      };
    case 'rejected':
      return {
        subject: 'محتاجين نراجع تحويلك',
        title: 'التحويل لسه ما اتقبلش',
        paragraphs: [`مقدرناش نقبل تحويلك لكورس «${course}».`],
        lines,
        quote: { label: 'السبب', text: (p.reason ?? '').split(/\r?\n/).map(stripHidden).filter(Boolean).join('\n') },
        button: 'افتح صفحة الدفع',
        path: '/checkout',
        note: 'لو الفلوس اتخصمت من حسابك، متحوّلش تاني قبل ما تكلمنا.',
      };
    case 'admin': {
      const name = plainTyped(p.name) || '(افتح الصفحة)';
      return {
        subject: `تحويل جديد مستني مراجعتك: ${amount}`,
        title: 'تحويل جديد',
        paragraphs: [`طالب بعت تحويل لكورس «${course}».`],
        lines: [
          { label: 'الاسم', value: name },
          { label: 'الإيميل', value: stripHidden(p.email ?? ''), ltr: true },
          { label: 'المبلغ', value: amount },
          { label: 'الكوبون', value: stripHidden(p.coupon ?? '') || 'من غير كوبون', ltr: !!p.coupon },
          { label: 'رقم العملية', value: reference || '(افتح الصفحة)', ltr: !!reference },
        ],
        button: 'راجع التحويلات',
        path: '/admin/payments',
        ...(p.more_waiting ? { note: 'وصلنا للحد الأقصى لتنبيهات الإيميل: ممكن تكون فيه تحويلات تانية مستنية على الصفحة من غير ما يوصلك إيميل عنها.' } : {}),
      };
    }
  }
}

/** Subject, plain text and HTML, right to left. `site` comes from siteUrl(). */
export function buildEmail(kind: Kind, payment: Payment, site: string): Mail {
  const c = content(kind, payment);
  const name = kind === 'admin' ? '' : plainTyped(payment.name, 40);
  const hi = name ? `أهلًا ${isolate(name)}،` : 'أهلًا،';
  const link = site + c.path;
  const text = [
    ...(kind === 'admin' ? [] : [hi]),
    c.title,
    ...c.paragraphs,
    c.lines.map((l) => `${l.label}: ${isolate(l.value)}`).join('\n'),
    ...(c.quote ? [`${c.quote.label}:\n${c.quote.text}`] : []),
    ...(c.note ? [c.note] : []),
    `${c.button}:\n${link}`,
    'Groo Academy',
  ].join('\n\n');

  const p = (s: string, style = '') => `<p style="font-size:16px;line-height:1.7;margin:0 0 14px;${style}">${s}</p>`;
  const rows = c.lines
    .map(
      (l) =>
        `<p style="font-size:15px;line-height:1.6;margin:0 0 8px;color:#5B665F">${escapeHtml(l.label)}<br><bdi dir="${l.ltr ? 'ltr' : 'rtl'}" style="font-size:17px;font-weight:bold;color:#1C2B22;word-break:break-word">${escapeHtml(l.value)}</bdi></p>`,
    )
    .join('');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:16px;background:#F4F7F5;font-family:Arial,Helvetica,sans-serif;color:#1C2B22">
<div dir="rtl" style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:20px;padding:24px;text-align:right;overflow-wrap:anywhere">
<p style="font-size:14px;font-weight:bold;color:#157A42;margin:0 0 12px">Groo Academy</p>
<h1 style="font-size:23px;line-height:1.4;margin:0 0 14px">${escapeHtml(c.title)}</h1>
${kind === 'admin' ? '' : p(name ? `أهلًا <bdi>${escapeHtml(name)}</bdi>،` : 'أهلًا،')}
${c.paragraphs.map((s) => p(escapeHtml(s))).join('')}
<div style="background:#F4F7F5;border-radius:14px;padding:14px 16px;margin:0 0 16px">${rows}</div>
${c.quote ? `<div style="border:2px solid #E8B84B;border-radius:14px;padding:12px 16px;margin:0 0 16px">${p(escapeHtml(c.quote.label), 'font-weight:bold')}<p dir="auto" style="font-size:16px;line-height:1.7;margin:0;white-space:pre-line">${escapeHtml(c.quote.text)}</p></div>` : ''}
${c.note ? p(escapeHtml(c.note), 'font-weight:bold') : ''}
<p style="margin:8px 0 16px"><a href="${escapeHtml(link)}" style="display:block;background:#15A655;color:#FFFFFF;text-align:center;text-decoration:none;font-weight:bold;font-size:17px;padding:15px 20px;border-radius:14px">${escapeHtml(c.button)}</a></p>
<p style="font-size:12px;color:#6B7570;margin:0;word-break:break-all"><bdi dir="ltr">${escapeHtml(link)}</bdi></p>
</div></body></html>`;
  return { subject: c.subject, text, html };
}
