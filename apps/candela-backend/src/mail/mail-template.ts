/** Shared layout for every email. Callers pass plain text only; all of it is escaped here. */

type ConfigReader = { get(key: string): unknown };

export type MailAction = { label: string; url: string };

export type MailContent = {
  /** Short summary shown next to the subject in the inbox list. */
  preview: string;
  heading: string;
  greeting?: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  action?: MailAction;
  secondaryAction?: MailAction;
  /** Smaller text under the buttons: expiry and safety notes. */
  notes?: string[];
  /** Last line of the email. */
  footer?: string;
};

const DEFAULT_FOOTER = 'This is an automated message. Please do not reply.';

// Apple Mail and some other apps load Poppins. Gmail and Outlook ignore web fonts and use the next one.
const FONT_URL = 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;600;700&display=swap';
const FONT = "font-family:Poppins,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const LOGO_PATH = '/updated_Web%20logo.png';

/**
 * Website address used in emails. MAIL_LINK_BASE_URL lets a developer machine send links that
 * open on any device, because FRONTEND_URL is localhost there.
 */
export function mailBaseUrl(config: ConfigReader): string {
  const configured = [config.get('MAIL_LINK_BASE_URL'), config.get('FRONTEND_URL')].find(
    (value): value is string => typeof value === 'string' && value.trim() !== '',
  );
  return (configured ?? 'http://localhost:3000').trim().replace(/\/+$/, '');
}

export function mailLink(config: ConfigReader, path: string, token: string): string {
  return `${mailBaseUrl(config)}${path}?token=${encodeURIComponent(token)}`;
}

export function hoursLabel(hours: number): string {
  if (hours >= 48 && hours % 24 === 0) return `${hours / 24} days`;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

export function renderMail(config: ConfigReader, content: MailContent): { text: string; html: string } {
  return { text: renderText(content), html: renderHtml(content, mailBaseUrl(config)) };
}

function renderText(content: MailContent): string {
  const actions = [content.action, content.secondaryAction].filter((a): a is MailAction => Boolean(a));
  const blocks = [
    content.greeting,
    ...content.paragraphs,
    content.details?.map((d) => `${d.label}: ${d.value}`).join('\n'),
    ...actions.map((a) => `${a.label}:\n${a.url}`),
    ...(content.notes ?? []),
    `Kandela\n${content.footer ?? DEFAULT_FOOTER}`,
  ];
  return blocks.filter(Boolean).join('\n\n');
}

function renderHtml(content: MailContent, baseUrl: string): string {
  const e = escapeHtml;
  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;${FONT}font-size:15px;line-height:24px;color:#334155;">${e(value)}</p>`;
  const small = (value: string) =>
    `<p style="margin:0 0 8px;${FONT}font-size:13px;line-height:20px;color:#64748b;">${e(value)}</p>`;

  // Mail apps cannot load pictures from a developer machine, so the name is used there.
  const brand = baseUrl.startsWith('https://')
    ? `<img src="${e(baseUrl + LOGO_PATH)}" width="146" height="40" alt="Kandela" style="display:block;margin:0 auto;border:0;width:146px;height:40px;${FONT}font-size:22px;font-weight:700;color:#0f172a;">`
    : `<span style="${FONT}font-size:22px;font-weight:700;color:#0f172a;">Kandela</span>`;

  const details = content.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">${content.details
        .map(
          (d) =>
            `<tr><td style="padding:10px 16px;${FONT}font-size:13px;line-height:20px;color:#64748b;" width="38%">${e(d.label)}</td><td style="padding:10px 16px;${FONT}font-size:14px;line-height:20px;font-weight:600;color:#0f172a;">${e(d.value)}</td></tr>`,
        )
        .join('')}</table>`
    : '';

  const button = (action: MailAction, primary: boolean) =>
    `<td style="border-radius:10px;background:${primary ? '#2563eb' : '#ffffff'};border:1px solid ${primary ? '#2563eb' : '#cbd5e1'};"><a href="${e(action.url)}" target="_blank" style="display:inline-block;padding:12px 24px;${FONT}font-size:15px;line-height:20px;font-weight:600;color:${primary ? '#ffffff' : '#334155'};text-decoration:none;border-radius:10px;">${e(action.label)}</a></td>`;
  const buttons = content.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr>${button(content.action, true)}${
        content.secondaryAction ? `<td width="12"></td>${button(content.secondaryAction, false)}` : ''
      }</tr></table>`
    : '';

  // Deliberately plain text, not links: the mail provider rewrites links through its own
  // tracking address, which some networks and ad blockers stop. This copy stays direct.
  const fallback = content.action
    ? `<tr><td style="padding:20px 32px;border-top:1px solid #e2e8f0;">${small('Button not working? Copy this address into your browser:')}${[
        content.action,
        content.secondaryAction,
      ]
        .filter((a): a is MailAction => Boolean(a))
        .map(
          (a) =>
            `<p style="margin:0 0 8px;${FONT}font-size:12px;line-height:18px;color:#475569;word-break:break-all;">${
              content.secondaryAction ? `${e(a.label)}: ` : ''
            }${e(a.url)}</p>`,
        )
        .join('')}</td></tr>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(content.heading)}</title>
<!--[if !mso]><!--><link rel="stylesheet" href="${e(FONT_URL)}"><!--<![endif]-->
<!--[if mso]><style>* { font-family: 'Segoe UI', Arial, sans-serif !important; }</style><![endif]-->
</head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${e(content.preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td align="center" style="padding:0 0 24px;">${brand}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:32px 32px 16px;">
<h1 style="margin:0 0 20px;${FONT}font-size:22px;line-height:30px;font-weight:700;color:#0f172a;">${e(content.heading)}</h1>
${content.greeting ? paragraph(content.greeting) : ''}${content.paragraphs.map(paragraph).join('')}${details}${buttons}${(content.notes ?? []).map(small).join('')}
</td></tr>
${fallback}
</table>
</td></tr>
<tr><td align="center" style="padding:20px 16px 0;${FONT}font-size:12px;line-height:18px;color:#64748b;">Kandela<br>${e(content.footer ?? DEFAULT_FOOTER)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
