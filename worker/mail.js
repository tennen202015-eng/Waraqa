// Sending email from the Worker.
// Option 1 (no domain needed): a Gmail account with an app password, over SMTP (port 465, TLS).
//   Secrets: GMAIL_USER, GMAIL_APP_PASSWORD. Optional: MAIL_NAME (sender name).
// Option 2: Resend (https://resend.com). Secrets: RESEND_API_KEY, MAIL_FROM ("Waraqa <no-reply@your-domain>").

const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (s) => {
  const bytes = typeof s === 'string' ? enc.encode(s) : s;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
};
const wrap76 = (s) => s.replace(/.{1,76}/g, (m) => m + '\r\n').trimEnd();
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);
const addr = (s) => String(s).replace(/[\r\n<>]/g, '').trim();

export function mailConfigured(env) {
  return !!((env.GMAIL_USER && env.GMAIL_APP_PASSWORD) || (env.RESEND_API_KEY && env.MAIL_FROM));
}

export async function sendMail(env, { to, subject, text, html }) {
  to = addr(to);
  if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD) return smtpSend(env, { to, subject, text, html });
  if (env.RESEND_API_KEY && env.MAIL_FROM) return resendSend(env, { to, subject, text, html });
  throw new Error('mail_not_configured');
}

async function resendSend(env, { to, subject, text, html }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html }),
  });
  if (!r.ok) throw new Error(`resend ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

function buildMessage({ from, fromName, to, subject, text, html }) {
  const boundary = 'b_' + crypto.randomUUID().replace(/-/g, '');
  const domain = from.split('@')[1] || 'waraqa';
  return [
    `From: ${fromName ? encWord(fromName) + ' ' : ''}<${from}>`,
    `To: <${to}>`,
    `Subject: ${encWord(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(text)),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap76(b64(html)),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

async function smtpSend(env, { to, subject, text, html }) {
  const user = addr(env.GMAIL_USER);
  const pass = String(env.GMAIL_APP_PASSWORD).replace(/\s+/g, '');
  const host = env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(env.SMTP_PORT || 465);
  const connect = env.__connect || (await import('cloudflare:sockets')).connect;
  const sock = connect({ hostname: host, port }, { secureTransport: 'on', allowHalfOpen: false });
  const w = sock.writable.getWriter();
  const r = sock.readable.getReader();
  let buf = '';
  let lines = [];
  const reply = async () => {
    for (;;) {
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        lines.push(line);
        if (/^\d{3}(?: |$)/.test(line)) {
          const out = { code: Number(line.slice(0, 3)), text: lines.join('\n') };
          lines = [];
          return out;
        }
      }
      const { value, done } = await r.read();
      if (done) throw new Error('smtp: connection closed');
      buf += dec.decode(value, { stream: true });
    }
  };
  const step = async (line, ok) => {
    if (line != null) await w.write(enc.encode(line + '\r\n'));
    const rep = await reply();
    if (!ok.includes(rep.code)) throw new Error(`smtp ${rep.code}: ${rep.text.slice(0, 200)}`);
    return rep;
  };
  const timer = setTimeout(() => { try { sock.close(); } catch {} }, 20000);
  try {
    await step(null, [220]);
    await step('EHLO waraqa.app', [250]);
    await step('AUTH PLAIN ' + b64('\0' + user + '\0' + pass), [235]);
    await step(`MAIL FROM:<${user}>`, [250]);
    await step(`RCPT TO:<${to}>`, [250, 251]);
    await step('DATA', [354]);
    const msg = buildMessage({ from: user, fromName: env.MAIL_NAME || 'ورقة', to, subject, text, html });
    await w.write(enc.encode(msg.replace(/\r\n\./g, '\r\n..') + '\r\n.\r\n'));
    await step(null, [250]);
    try { await step('QUIT', [221]); } catch {}
  } finally {
    clearTimeout(timer);
    try { await w.close(); } catch {}
    try { sock.close(); } catch {}
  }
}

export function resetEmail(link, name) {
  const hi = name ? `أهلاً ${name}،` : 'أهلاً،';
  const text = `${hi}\n\nطلبت إعادة تعيين كلمة المرور لحسابك في «ورقة». افتح الرابط التالي لاختيار كلمة مرور جديدة:\n\n${link}\n\nالرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة.\nإذا لم تطلب ذلك فتجاهل هذه الرسالة، ولن يتغير شيء في حسابك.\n\nورقة`;
  const html = `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f4f6fb;font-family:Tahoma,Arial,sans-serif;color:#1b2230">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:14px;padding:28px 26px;text-align:right" dir="rtl">
<tr><td style="font-size:22px;font-weight:bold;color:#2952cc;padding-bottom:14px">ورقة</td></tr>
<tr><td style="font-size:16px;line-height:1.8">${hi}<br>طلبت إعادة تعيين كلمة المرور لحسابك. اضغط الزر لاختيار كلمة مرور جديدة.</td></tr>
<tr><td style="padding:22px 0"><a href="${link}" style="display:inline-block;background:#2952cc;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:13px 28px;border-radius:10px">تعيين كلمة مرور جديدة</a></td></tr>
<tr><td style="font-size:13px;color:#5b6475;line-height:1.8">الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة. إذا لم تطلب ذلك فتجاهل هذه الرسالة، ولن يتغير شيء في حسابك.</td></tr>
<tr><td style="font-size:12px;color:#8a93a3;padding-top:16px;word-break:break-all" dir="ltr">${link}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: 'إعادة تعيين كلمة المرور في ورقة', text, html };
}
