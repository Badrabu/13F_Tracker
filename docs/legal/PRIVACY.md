# Privacy Policy (DRAFT)

> **Draft for lawyer review. Not legal advice.** Replace every [TODO] before publishing. Check requirements that
> apply to you (for example GDPR, UK GDPR, CCPA) with counsel.

Last updated: [TODO date]. Controller: [TODO legal name, address, contact email].

## What we collect, and why
| Data | Why | Where it lives |
|---|---|---|
| Email address | Sign in, receipts, account notices | Our database (Cloudflare D1) |
| Sign-in and session tokens | Keep you signed in | Stored only as one-way hashes; the session cookie is `HttpOnly` |
| Plan and subscription status, Stripe customer id | Know whether you have Plus | Our database; payment details stay with Stripe |
| Hashed IP address | Limit abuse of sign-in requests | Our database, cleared by routine clean-up (usually within a day or two) |
| Your portfolio and index choices | Power the comparison tools | **Your browser only**, unless you turn on sync later |
| A random visitor cookie | Keep your watchlist on this site | Cloudflare Durable Object |

We do not sell personal data, and we do not run third-party advertising or analytics trackers [TODO confirm].

## Who else sees it
Cloudflare (hosting and database), Stripe (payments), Resend (sign-in emails) [TODO update if providers change].
They process data for us under their own terms.

## How long we keep it
Account data until you delete your account. Sign-in tokens expire in 15 minutes and are cleared by routine clean-up shortly after.
Sessions last up to 30 days. Payment records are kept by Stripe as the law requires.

## Your choices and rights
You can sign out, delete your account in one step on the Account page, and clear the data stored in your browser
yourself. Depending on where you live you may also ask to see, correct or export your data: contact [TODO email].
[TODO add lawful bases, international transfer wording, supervisory authority and children's data statement if
your counsel requires them.]

## Cookies
`fw_session` (signed-in state, only if you sign in) and `fw_visitor` (your watchlist on this site). Both are
essential to features you ask for. Your portfolio is kept in your browser's local storage.

## Changes
We will post changes here and, for material changes, tell you by email.
