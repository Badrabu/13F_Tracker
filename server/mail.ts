/** Transactional email through Resend's HTTP API. Only the sign-in link is sent today. */
export type MailEnv = { RESEND_API_KEY?: string; MAIL_FROM?: string };
export const mailConfigured = (e: MailEnv) => Boolean(e.RESEND_API_KEY && e.MAIL_FROM);

export function signInEmail(link: string) {
  const text = `Use this link to sign in to Filing Watch. It works once and expires in 15 minutes.\n\n${link}\n\nIf you did not ask for this, you can ignore this email. Nobody can sign in without the link.`;
  const html = `<p>Use this link to sign in to Filing Watch. It works once and expires in 15 minutes.</p><p><a href="${link}">Sign in to Filing Watch</a></p><p style="color:#667">If you did not ask for this, you can ignore this email. Nobody can sign in without the link.</p>`;
  return { subject: "Your Filing Watch sign-in link", text, html };
}

export async function sendSignInEmail(env: MailEnv, to: string, link: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!mailConfigured(env)) return false;
  const body = { from: env.MAIL_FROM, to: [to], ...signInEmail(link) };
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}
