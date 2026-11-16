import nodemailer from 'nodemailer';
import { env } from '../config/env';
import type { EmailJob } from './queues';

const transport = nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: false });

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Plain, typographic email — no gradients, no hero images. Looks like a note from the lab. */
function render(job: EmailJob) {
  const cta = job.cta
    ? `<p style="margin:28px 0 0"><a href="${esc(job.cta.url)}" style="background:#14151A;color:#F6F5F1;padding:10px 16px;border-radius:6px;text-decoration:none;font:500 14px system-ui">${esc(job.cta.label)} →</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#F6F5F1;padding:40px 16px">
  <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #E3E1DA;border-radius:8px">
  <tr><td style="padding:28px 32px;border-bottom:1px solid #E3E1DA;font:600 15px system-ui;color:#14151A">
    <span style="display:inline-block;width:10px;height:10px;background:#E8590C;border-radius:2px;margin-right:8px"></span>Labo</td></tr>
  <tr><td style="padding:28px 32px;font:15px/1.6 system-ui;color:#3A3B40">
    <h1 style="font:400 26px Georgia,serif;color:#14151A;margin:0 0 12px">${esc(job.heading)}</h1>
    <p style="margin:0;white-space:pre-line">${esc(job.body)}</p>${cta}
  </td></tr>
  <tr><td style="padding:16px 32px;border-top:1px solid #E3E1DA;font:12px system-ui;color:#8A8983">Sent by Labo · You can change email preferences in Settings.</td></tr>
  </table></body></html>`;
}

export async function sendEmail(job: EmailJob) {
  await transport.sendMail({
    from: env.MAIL_FROM,
    to: job.to,
    subject: job.subject,
    text: `${job.heading}\n\n${job.body}${job.cta ? `\n\n${job.cta.label}: ${job.cta.url}` : ''}`,
    html: render(job),
  });
}
