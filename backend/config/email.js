import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { env, isProduction } from './env.js';
import { HttpError } from '../lib/http.js';

const user = process.env.EMAIL_USER?.trim();
const pass = process.env.EMAIL_PASS?.replace(/\s+/g, '');
const resendKey = process.env.RESEND_API_KEY?.trim();

const gmail = user && pass ? nodemailer.createTransport({ service: 'gmail', auth: { user, pass } }) : null;
const resend = resendKey ? new Resend(resendKey) : null;

export const emailProvider = () => (gmail ? 'gmail' : resend ? 'resend' : null);

const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const layout = (title, body) => `<!doctype html>
<html lang="en"><body style="margin:0;background:#fff;color:#171717;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:460px;margin:0 auto;padding:48px 24px;font-size:15px;line-height:1.6">
<p style="margin:0 0 32px;font-weight:600">DayToDay</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:600">${title}</h1>
${body}
</div></body></html>`;

const codeBlock = (code) =>
  `<p style="margin:24px 0;font:600 30px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:6px">${code}</p>`;
const note = (text) => `<p style="margin:24px 0 0;font-size:13px;color:#737373">${text}</p>`;

async function sendMail({ to, subject, html, text }) {
  let failure = 'No email provider is configured';

  if (gmail) {
    try {
      await gmail.sendMail({ from: process.env.EMAIL_FROM || `"DayToDay" <${user}>`, to, subject, html, text });
      return;
    } catch (error) {
      failure = error.message;
    }
  }
  if (resend) {
    const from = process.env.EMAIL_FROM || process.env.RESEND_FROM || 'DayToDay <security@mails.nandeesh.dev>';
    const { error } = await resend.emails.send({ from, to, subject, html, text }).catch((error) => ({ error }));
    if (!error) return;
    failure = error.message;
  }

  if (!isProduction) {
    // Development only: codes must never reach production logs.
    console.log(`\n[email to ${to}] ${subject}\n${text}\n`);
    return;
  }
  console.error('Email could not be sent:', failure);
  throw new HttpError(502, 'We could not send the email. Try again in a few minutes.');
}

export const sendLoginCode = (to, code) =>
  sendMail({
    to,
    subject: `${code} is your DayToDay code`,
    text: `Your sign-in code is ${code}. It expires in 10 minutes. If this was not you, change your password.`,
    html: layout('Your sign-in code', codeBlock(code) + note('Expires in 10 minutes. If this was not you, change your password.')),
  });

export const sendPasswordReset = (to, token) => {
  const url = `${env.frontendUrl}/reset-password#${token}`;
  return sendMail({
    to,
    subject: 'Reset your DayToDay password',
    text: `Choose a new password: ${url}\n\nThe link works once and expires in 30 minutes. Ignore this email if you did not ask for it.`,
    html: layout(
      'Reset your password',
      `<p style="margin:24px 0"><a href="${url}" style="display:inline-block;background:#171717;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:500">Choose a new password</a></p>` +
        note('The link works once and expires in 30 minutes. Ignore this email if you did not ask for it.')
    ),
  });
};

export const sendNewDeviceAlert = (to, { browser, os, ip }) =>
  sendMail({
    to,
    subject: 'New sign-in to DayToDay',
    text: `New sign-in: ${browser} on ${os}, IP ${ip}. If this was not you, change your password and sign out other devices.`,
    html: layout(
      'New sign-in',
      `<p style="margin:0">${escapeHtml(browser)} on ${escapeHtml(os)}<br>IP ${escapeHtml(ip)}</p>` +
        note('If this was not you, change your password and sign out other devices in Settings.')
    ),
  });

export const sendVaultCode = (to, code, itemTitle) =>
  sendMail({
    to,
    subject: `${code} opens your vault link`,
    text: `Enter ${code} to reveal "${itemTitle}". It expires in 10 minutes. If you did not open this link, ignore this email.`,
    html: layout(
      `Reveal ${escapeHtml(itemTitle)}`,
      codeBlock(code) + note('Expires in 10 minutes. If you did not open this link, ignore this email.')
    ),
  });
