import nodemailer, { type Transporter } from 'nodemailer';
import { env, isTest, smtpEnabled } from '../config/env.ts';

let transporter: Transporter;

if (smtpEnabled) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
} else {
  // No SMTP configured: render the message and print it, so links can be followed in development.
  transporter = nodemailer.createTransport({ jsonTransport: true });
}

/** Messages sent while running tests, so specs can read verification links. */
export const sentMail: { to: string; subject: string; html: string; text?: string }[] = [];

export async function sendMail(opts: { to: string; subject: string; html: string; text?: string }) {
  if (isTest) {
    sentMail.push(opts);
    return;
  }
  try {
    await transporter.sendMail({ from: env.EMAIL_FROM, ...opts });
    if (!smtpEnabled) {
      console.info(`\n📧 [dev mail] To: ${opts.to}\n   Subject: ${opts.subject}\n   ${opts.text ?? ''}\n`);
    }
  } catch (err) {
    console.error('Failed to send email', err);
  }
}

const layout = (title: string, body: string) => `<!doctype html><html><body style="margin:0;background:#f6f5f2;font-family:Georgia,serif;color:#1c1917">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:12px;padding:40px">
<tr><td style="font-size:22px;font-weight:bold;padding-bottom:24px">BlogSphere</td></tr>
<tr><td style="font-size:20px;padding-bottom:16px">${title}</td></tr>
<tr><td style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#44403c">${body}</td></tr>
</table></td></tr></table></body></html>`;

const button = (href: string, label: string) =>
  `<p style="margin:28px 0"><a href="${href}" style="background:#1c1917;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none">${label}</a></p>
   <p style="font-size:12px;color:#78716c">Or paste this link into your browser:<br>${href}</p>`;

export const emails = {
  verifyEmail: (name: string, link: string) => ({
    subject: 'Verify your BlogSphere email',
    html: layout(`Welcome, ${name}`, `Confirm your email address to start writing and commenting.${button(link, 'Verify email')}`),
    text: `Verify your email: ${link}`,
  }),
  resetPassword: (name: string, link: string) => ({
    subject: 'Reset your BlogSphere password',
    html: layout('Password reset', `Hi ${name}, use the button below to choose a new password. The link expires in 1 hour. If you didn't ask for this, you can ignore this email.${button(link, 'Reset password')}`),
    text: `Reset your password: ${link}`,
  }),
  newsletterConfirm: (link: string) => ({
    subject: 'Confirm your BlogSphere newsletter subscription',
    html: layout('One more step', `Please confirm you want to receive the BlogSphere newsletter.${button(link, 'Confirm subscription')}`),
    text: `Confirm your subscription: ${link}`,
  }),
  notification: (message: string, link: string) => ({
    subject: message,
    html: layout('New activity', `${message}${button(link, 'View on BlogSphere')}<p style="font-size:12px;color:#78716c">You can turn off email notifications in your settings.</p>`),
    text: `${message}\n${link}`,
  }),
  campaign: (subject: string, bodyHtml: string, unsubscribeLink: string) => ({
    subject,
    html: layout(subject, `${bodyHtml}<hr style="border:none;border-top:1px solid #e7e5e4;margin:32px 0"><p style="font-size:12px;color:#78716c">You're receiving this because you subscribed to BlogSphere. <a href="${unsubscribeLink}">Unsubscribe</a></p>`),
    text: `${subject}\n\nUnsubscribe: ${unsubscribeLink}`,
  }),
};
