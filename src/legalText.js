// Field-owner, organizer and staff legal text for the "Terms updated for 2027"
// re-accept (branch legal-text-2027, from the Dec 11 2026 Atlas legal draft
// and its AI review). NOT REVIEWED BY AN ATTORNEY. This file is identical in
// atlas-owners-app and atlas-major-app; change both together.
// Contact is email and Discord only, and disputes go to "courts located in
// Michigan" with no county (Michael, Dec 29); add the mailing address once
// Atlas has its PO box or virtual mailbox (never a home address). Make sure
// support@airsoftatlas.app exists (Privacy section 5 sends Deactivate
// requests there; Atlas handles them by hand, and Delete Account lives in the
// Field Owner app's Settings). Bump
// CURRENT_TERMS_VERSION whenever the text changes meaningfully — that
// forces every existing owner to re-accept before they can keep using the
// app, the same way a first-time signup does. Separate from the player
// app's own legal text — owners agree to a version tailored to running a
// field, not to playing at one.
export const CURRENT_TERMS_VERSION = "2027-01-01";

// Short "what changed" lists for accounts that accepted an earlier version.
// The re-accept screen shows them first, with the full documents one tap
// away. Plain summaries of the text below, not a substitute for it.
export const TERMS_CHANGES_2027 = [
  "No monthly subscription: how the Atlas Fee, payouts, vouchers and chargebacks work.",
  "Players always see their total, Atlas Fee included, before they pay.",
  "What you can and can't do with player information, including children's details and registration answers.",
  "Deleting or deactivating your account, and how long waivers are kept.",
  "Michigan law applies, and we'll always ask you here before new terms take effect.",
];
export const ORGANIZER_TERMS_CHANGES_2027 = [
  "You need written permission from each venue, and general liability insurance of at least $1,000,000 per occurrence.",
  "Fees, payouts and cancellations: players get vouchers, or you handle refunds yourself if Atlas has set up your account that way.",
  "What you can and can't do with player information, including children's details and registration answers.",
  "Deleting or deactivating your account, and how long waivers are kept.",
  "Michigan law applies, and we'll always ask you here before new terms take effect.",
];

export const TERMS_OF_USE = `Last updated: January 1, 2027

1. Acceptance of Terms
These Terms are an agreement between you, and any business you act for, and Airsoft Atlas, LLC, a Michigan limited liability company ("Atlas"). By creating a field-owner account or using the Atlas Field Owner app (the "App"), you agree to these Terms of Use. If you do not agree, do not use the App.

2. Eligibility & Authority
You must be authorized to act on behalf of any field you claim or manage. Claiming a field you do not have the authority to represent is a violation of these Terms.

3. What Atlas Is — and Isn't
Atlas is a platform that helps you list your field, manage events, and connect with players actively looking for games. Atlas is not a co-operator of your field, and does not supervise, staff, or assume any responsibility for events you create, run, or the actual conduct of play at your location. You remain solely responsible for your field's safety, rules, and legal compliance.

4. Your Listing & Content
You're responsible for the accuracy of your field's listing — hours, rules, amenities, pricing, and anything else you enter. You retain ownership of what you upload (photos, waiver text, event banners, etc.), but grant Atlas a license to store, display, and distribute it within the App as needed to provide the service.

5. Waivers You Create
Any waiver text you write or reuse across events is yours — Atlas provides the tool to collect e-signatures against it, but does not review, draft, or guarantee the legal sufficiency of your waiver language. You are responsible for ensuring your waiver actually protects you.

6. Player Data You Can See
Through the App, you can see real names and waiver signatures for players attending your own events, and real booking/check-in data. This includes children's names and dates of birth and guardians' phone numbers on bookings with children, and answers to registration questions. You agree to use this information only for operating your field, not for any other purpose, and not to share it beyond what's reasonably necessary to run your events. You may not use player information to market to players, sell it, or add it to other mailing lists. You are responsible for anyone you add as staff and for how they use what they can see.

7. Player Bans
The App lets you ban a player from your own field. This is a tool for your own field's safety and management — Atlas does not mediate or arbitrate disputes over a ban you issue.

8. Fees and Payouts
Atlas has no monthly subscription. Atlas charges the Atlas Fee on each paid booking: 3.5% of the ticket price plus $1.30 per ticket, capped at $5 per ticket for field events, and figured on rentals and add-ons too. It covers ticketing and card payment processing. You choose once whether players pay the Atlas Fee at checkout or it comes out of your payout, and that choice can't be changed later in the App. Players see the total they will pay, including any Atlas Fee, before they pay. Ticket payments are processed by Stripe and paid out to your own Stripe account, which requires you to finish Stripe's account setup and agree to Stripe's terms. Atlas may change its fees with at least 30 days' notice; changes apply only to events published after the change.

8a. Canceled Events and Vouchers
Atlas does not give players refunds. If you cancel an event in the App, every player who paid receives an Atlas voucher for the ticket price they paid, usable at your field's future events, expiring after the number of days you choose (at least 12 months). You can also give an individual player a voucher. Vouchers you issue are your obligation to honor. You remain responsible for any refund duties that apply to you under the law or your own posted policies.

8b. Disputes and Chargebacks
If a player disputes a charge for one of your events with their card issuer and the dispute is lost, Atlas may recover the disputed ticket amount from you, including by reversing the related payout.

9. Prohibited Conduct
You agree not to impersonate another field or business, misrepresent your field's real status or authority to claim it, upload unlawful or infringing content, or interfere with the App's security or infrastructure.

10. Termination
Atlas may suspend or terminate accounts that violate these Terms. You may delete your account at any time from within the App.

11. Disclaimers
The App is provided "as is," without warranties of any kind. Atlas does not guarantee uninterrupted service or that your listing will drive any particular level of player interest.

12. Limitation of Liability
To the maximum extent permitted by law, Atlas is not liable for indirect, incidental, or consequential damages arising from your use of the App, including damages related to events you host.

13. Changes to These Terms
When we change these Terms in a way that matters, we'll show you the new version in the App and ask you to accept it before you keep using Atlas. Until you accept, the version you last accepted still applies to you.

14. Governing Law
These Terms are governed by the laws of the State of Michigan, without regard to its conflict-of-law rules. Any dispute that we can't resolve by talking it through will be heard in the state or federal courts located in Michigan, and you and Atlas agree to those courts' jurisdiction. Either of us may bring a qualifying claim in small claims court instead.

15. Contact
Airsoft Atlas, LLC. Email support@airsoftatlas.app, or reach us on the Atlas Discord.`;

export const PRIVACY_POLICY = `Last updated: January 1, 2027

1. What This Covers
This policy describes how Airsoft Atlas, LLC ("Atlas") collects, uses, and shares information when you use the Field Owner app.

2. Information We Collect
Account info (email, password, your name), field and event details you enter, and payout and identity details you enter directly with Stripe when you set up payouts (Atlas never sees your bank details). We also collect real player activity tied to your events (bookings, check-ins, waiver signatures and registration answers) so you can manage your own field, and event page views, checkout counts and the rough area your players come from, which are shown to you as totals only.

3. How We Use Information
To operate the app's core features, display your field's listing to players, and give you visibility into who's booked, checked in, or signed a waiver for your own events.

4. How Information Is Shared
Player names and waiver signatures tied to your events are shown to you as the field owner. Your field's public listing (name, hours, amenities, photos) is visible to all players using the Atlas player app. Atlas runs on Google Firebase, uses Stripe for payment processing and Resend for email; they process and store data as our service providers. We do not sell your personal information or your players' information.

5. Data Retention & Deletion
You have two choices. To delete your account, use Delete Account in Settings in the Atlas Field Owner app, or email support@airsoftatlas.app; we erase your account and its information within 30 days. If you'd rather step away without deleting, email support@airsoftatlas.app and we'll deactivate your account instead: we hide it and keep your information for 12 months in case you come back, and if you don't come back within 12 months, we delete it permanently. In both cases we keep payment, payout and booking records for tax, accounting and dispute purposes, and waiver signatures collected for your events are kept for 7 years after the event, or until the youngest person who signed turns 21, whichever is later, as a record for both you and the player who signed.

6. Your Rights
You can ask us for a copy of your information, or ask us to correct or delete it, by emailing support@airsoftatlas.app. We'll respond within 45 days. You can also change most of it directly in the app.

7. Security
We use reasonable technical measures, including Firebase's security rules, to protect your information. No system is perfectly secure.

8. Changes to This Policy
When we change this policy in a way that matters, we'll show you the new version in the App and ask you to accept it before you keep using Atlas.

9. Contact
Airsoft Atlas, LLC. Email support@airsoftatlas.app, or reach us on the Atlas Discord.`;

export const EULA = `Last updated: January 1, 2027

1. License Grant
Atlas grants you a limited, non-exclusive, non-transferable, revocable license to install and use the Atlas Field Owner app to manage your own field's listing and events.

2. Restrictions
You may not copy, modify, reverse engineer, decompile, resell, or sublicense the app, or remove proprietary notices from it.

3. Ownership
Atlas and its licensors retain all right, title, and interest in the app itself. This does not affect your ownership of content you personally upload, including your field's photos and waiver text.

4. Updates
Atlas may release updates and may require you to install them to continue using the app.

5. Termination
This license terminates automatically if you violate this Agreement or delete your account.

6. Disclaimer of Warranties
The app is provided "as is" and "as available," without warranty of any kind.

7. Limitation of Liability
To the maximum extent permitted by law, Atlas is not liable for damages arising from your use or inability to use the app.

8. Governing Law
This Agreement is governed by the same law, and disputes go to the same courts, as the Terms of Use.

9. Entire Agreement
This Agreement, together with the Terms of Use and Privacy Policy, is the entire agreement between you and Airsoft Atlas, LLC about the app.`;

// ---------------------------------------------------------------------------
// ORGANIZER AGREEMENT (added 2026-10-19) — for accounts that run events at
// venues they don't own via Atlas Major. DRAFT, NOT REVIEWED BY AN ATTORNEY:
// no real organizer should onboard until someone qualified reviews it,
// especially the sections on venue permission, insurance, fees, and what
// happens to a player's money when an event is canceled. Accepted under its
// OWN key (acceptedOrganizerTermsVersion on owners/{uid}) — separate from the
// field-owner acceptedTermsVersion above, because one person can hold both
// roles and each has different terms. Bump ORGANIZER_TERMS_VERSION whenever
// this text changes meaningfully.
// ---------------------------------------------------------------------------
export const ORGANIZER_TERMS_VERSION = "2027-01-01-organizer";

export const ORGANIZER_TERMS_OF_USE = `DRAFT — pending legal review. Last updated: January 1, 2027

1. Acceptance of Terms
These Terms are an agreement between you, and any organization you act for, and Airsoft Atlas, LLC, a Michigan limited liability company ("Atlas"). By creating an organizer account or using the Atlas for Organizers app (the "App"), you agree to these Terms of Use. If you do not agree, do not use the App.

2. Eligibility & Authority
You must be at least 18 and authorized to act for the organization or group you run events for. You must have written permission from each venue's owner or operator to hold your event there, and show it to Atlas if asked. You must carry general liability insurance of at least $1,000,000 per occurrence for each event, and show proof to Atlas if asked.

3. What Atlas Is — and Isn't
Atlas is a platform that helps you list your events, sell tickets, and connect with players looking for games. Atlas is not a co-organizer, host, or operator of your events or of any venue, and does not supervise, staff, or assume any responsibility for the events you create, run, or the conduct of play at your venue. You remain solely responsible for safety, rules, insurance, permits, and legal compliance for every event you run.

4. Your Events & Content
You're responsible for the accuracy of your event listings — dates, venue, address, pricing, rules, and anything else you enter. You retain ownership of what you upload (photos, waiver text, event banners, etc.), but grant Atlas a license to store, display, and distribute it within Atlas as needed to provide the service.

5. Waivers You Create
Any waiver text you write is yours — Atlas provides the tool to collect e-signatures against it, but does not review, draft, or guarantee the legal sufficiency of your waiver language. You are responsible for ensuring your waiver actually protects you.

6. Player Data You Can See
Through the App, you can see real names and waiver signatures for players attending your own events, and real booking/check-in data. This includes children's names and dates of birth and guardians' phone numbers on bookings with children, and answers to your registration questions. You agree to use this information only for operating your events, not for any other purpose, and not to share it beyond what's reasonably necessary to run them. You may not use player information to market to players, sell it, or add it to other mailing lists. You are responsible for anyone you add as staff and for how they use what they can see.

7. Tickets, Fees & Payouts
Ticket payments are processed by Stripe. Atlas charges the Atlas Fee, which covers ticketing and card payment processing: 3.5% of the ticket price plus $1.30 per ticket, with no per-ticket cap. For each event you choose who pays it: it is deducted from your payout and players pay the ticket price you set; it is added to the player's price at checkout; or it is split, where players pay a card payment processing portion of 2.9% of the ticket price plus $0.30 per ticket at checkout and the rest is deducted from your payout. The choice locks once the event has its first booking. Players see the total they will pay, including any Atlas Fee, before they pay. Payouts go to your own Stripe account and require you to complete Stripe's account setup, and you agree to Stripe's own terms. Atlas may change its fees with at least 30 days' notice; changes apply only to events published after the change.

8. Canceled Events
Atlas does not give players refunds. If you cancel an event, players who already paid receive an Atlas voucher for the amount of their ticket, redeemable on your other events, rather than a refund through Stripe. Each voucher shows its expiry date. If Atlas has set up your account so that you handle cancellations yourself, no vouchers are issued: players are told you will contact them, and you are responsible for contacting them and for any refunds you owe. You are responsible for honoring vouchers issued for your canceled events, and for any additional refund obligations that apply to you under the law or your own policies. If players dispute charges for one of your events and the disputes are lost, Atlas may recover those amounts from you, including by reversing the related payouts.

8a. Venue Waivers
If the venue has its own waiver, you can require players to sign it in the App. Atlas presents and records it but does not review it.

9. Prohibited Conduct
You agree not to impersonate another person or organization, misrepresent your events or your authority to hold them, upload unlawful or infringing content, or interfere with the App's security or infrastructure.

10. Termination
Atlas may suspend or terminate accounts that violate these Terms. You may delete your account at any time from within the App.

11. Disclaimers
The App is provided "as is," without warranties of any kind. Atlas does not guarantee uninterrupted service or that your events will draw any particular level of player interest.

12. Limitation of Liability
To the maximum extent permitted by law, Atlas is not liable for indirect, incidental, or consequential damages arising from your use of the App, including damages related to events you host.

13. Changes to These Terms
When we change these Terms in a way that matters, we'll show you the new version in the App and ask you to accept it before you keep using Atlas. Until you accept, the version you last accepted still applies to you.

14. Governing Law
These Terms are governed by the laws of the State of Michigan, without regard to its conflict-of-law rules. Any dispute that we can't resolve by talking it through will be heard in the state or federal courts located in Michigan, and you and Atlas agree to those courts' jurisdiction. Either of us may bring a qualifying claim in small claims court instead.

15. Contact
Airsoft Atlas, LLC. Email support@airsoftatlas.app, or reach us on the Atlas Discord.`;

export const ORGANIZER_PRIVACY_POLICY = `DRAFT — pending legal review. Last updated: January 1, 2027

1. What This Covers
This policy describes how Airsoft Atlas, LLC ("Atlas") collects, uses, and shares information when you use the Atlas for Organizers app.

2. Information We Collect
Account info (email, password, your name), event and venue details you enter, and payout information handled by our payment processor (Atlas does not directly store your bank or card details). We also collect real player activity tied to your events (bookings, check-ins, waiver signatures and registration answers) so you can run your own events, and event page views, checkout counts and the rough area your players come from, which are shown to you as totals only.

3. How We Use Information
To operate the app's core features, display your events to players, and give you visibility into who's booked, checked in, or signed a waiver for your own events.

4. How Information Is Shared
Player names and waiver signatures tied to your events are shown to you as the organizer. Your public event listings (title, date, venue, address, price, photos) are visible to all players using the Atlas player app. Atlas runs on Google Firebase, uses Stripe for payment processing and Resend for email; they process and store data as our service providers. We do not sell your personal information or your players' information.

5. Data Retention & Deletion
You have two choices. To delete your account, use Delete Account in Settings in the Atlas Field Owner app, or email support@airsoftatlas.app; we erase your account and its information within 30 days. If you'd rather step away without deleting, email support@airsoftatlas.app and we'll deactivate your account instead: we hide it and keep your information for 12 months in case you come back, and if you don't come back within 12 months, we delete it permanently. In both cases we keep payment, payout and booking records for tax, accounting and dispute purposes, and waiver signatures collected for your events are kept for 7 years after the event, or until the youngest person who signed turns 21, whichever is later, as a record for both you and the player who signed.

6. Your Rights
You can ask us for a copy of your information, or ask us to correct or delete it, by emailing support@airsoftatlas.app. We'll respond within 45 days. You can also change most of it directly in the app.

7. Security
We use reasonable technical measures, including Firebase's security rules, to protect your information. No system is perfectly secure.

8. Changes to This Policy
When we change this policy in a way that matters, we'll show you the new version in the App and ask you to accept it before you keep using Atlas.

9. Contact
Airsoft Atlas, LLC. Email support@airsoftatlas.app, or reach us on the Atlas Discord.`;

export const ORGANIZER_EULA = `DRAFT — pending legal review. Last updated: January 1, 2027

1. License Grant
Atlas grants you a limited, non-exclusive, non-transferable, revocable license to install and use the Atlas for Organizers app to manage your own events.

2. Restrictions
You may not copy, modify, reverse engineer, decompile, resell, or sublicense the app, or remove proprietary notices from it.

3. Ownership
Atlas and its licensors retain all right, title, and interest in the app itself. This does not affect your ownership of content you personally upload, including your event photos and waiver text.

4. Updates
Atlas may release updates and may require you to install them to continue using the app.

5. Termination
This license terminates automatically if you violate this Agreement or delete your account.

6. Disclaimer of Warranties
The app is provided "as is" and "as available," without warranty of any kind.

7. Limitation of Liability
To the maximum extent permitted by law, Atlas is not liable for damages arising from your use or inability to use the app.

8. Governing Law
This Agreement is governed by the same law, and disputes go to the same courts, as the Terms of Use.

9. Entire Agreement
This Agreement, together with the Terms of Use and Privacy Policy, is the entire agreement between you and Airsoft Atlas, LLC about the app.`;

// ── Field Staff Logins (2026-10-27) ──────────────────────────────────────
// DRAFT — written by Claude for Michael's review, not reviewed by an
// attorney. Covers minors' personal data, so worth a lawyer's read before
// relying on it. Bump STAFF_AGREEMENT_VERSION whenever the text changes
// meaningfully: every staff member then has to accept again before their
// next check-in (the staff grant's agreementVersion is checked on sign-in).
// Not bumped for 2027 (Michael wants the update as easy as possible): the
// only staff changes are the support contact, the "Terms of Use" name and the
// line on suspended access, and bumping would stop every staff member at
// their next check-in. New staff accept the new text.
export const STAFF_AGREEMENT_VERSION = "2026-10-27-draft";
export const STAFF_SUPPORT_CONTACT = "support@airsoftatlas.app";

export function staffAgreementText(fieldNames) {
  const list = (fieldNames || []).filter(Boolean);
  const field = list.length === 0 ? "the field" : list.length === 1 ? list[0] : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
  return `DRAFT — pending legal review.

Atlas Staff Agreement

${field} has added you as staff on Atlas so you can check players in at their events. Before you start, please read and agree to the following.

1. What you'll have access to
On event days, you'll be able to see that event's roster and check players in. This includes players' names and callsigns, whether they've paid and signed the waiver, and, for parties with children, each child's legal name, date of birth and their guardian's name and phone number.

2. Use it only for check-in
You'll use this information only to check players in and run the event for ${field}. You won't use it for anything else, including contacting players for your own reasons.

3. Don't copy or share it
You won't screenshot, copy, write down, export or share any player's information with anyone outside ${field}'s staff. That includes posting it anywhere.

4. Children's information needs extra care
Information about minors is especially sensitive. Only look at it when you need it to check a party in.

5. Keep your login to yourself
Your Atlas login is for you only. Don't share it or let anyone else check players in under your account. Every check-in records who did it.

6. Access can end at any time
${field} can remove your staff access at any time, and it ends immediately. Access also only works around event days. Atlas may also suspend your access if it believes player information has been misused.

7. Report problems
If you think player information has been seen or shared by someone who shouldn't have it, tell ${field} and Atlas right away at ${STAFF_SUPPORT_CONTACT}.

8. Atlas's terms still apply
This agreement is in addition to Atlas's Terms of Use and Privacy Policy.`;
}
