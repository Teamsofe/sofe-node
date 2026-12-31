import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: { absolute: 'Sofe Events Terms of Use' },
  description: 'Terms governing event hosting, ticketing fees, automated crypto and fiat payment gateway split payouts, refunds, attendee data privacy, marketing consent, and +5 XP fair use on Sofe Events.',
};

const SECTIONS = [
  {
    title: '1. Platform Role',
    body: 'Sofe Events is a ticketing, discovery, registration, and check-in infrastructure provided by Sofe Node. Unless explicitly labeled as an official "Sofe Node Community Event", Sofe Node is not the organizer, host, sponsor, or guarantor of third-party events listed on the platform. Hosts remain solely responsible for event delivery, venue safety, speakers, licensing, and local regulatory compliance.',
  },
  {
    title: '2. Host Eligibility & Visibility Rules',
    body: 'Event hosts must hold a valid Sofe Node account and provide accurate event details (date, time, venue or stream link, capacity, and refund terms). Hosts may publish events as Public (indexed and visible on /events) or Private (link-only and hidden from public listings and search engines). Misleading, fraudulent, or duplicate listings may be paused or removed without notice.',
  },
  {
    title: '3. Ticketing Fees & Pricing Transparency',
    body: 'Free events carry a ₦0 platform fee forever. For paid tickets on the Paid Starter tier, Sofe Events charges 3.5% + ₦50 per paid ticket sold (hosts choose whether the buyer pays the fee on top of the ticket price or the host absorbs it). Verified Organizer Pro plans (₦25,000/month) qualify for 0% Sofe Events platform fees on paid tickets.',
  },
  {
    title: '4. Payments, Sofe Wallet & Automated Split Payouts',
    body: 'Sofe Wallet checkout is strictly reserved for official Sofe Node Community Events. External public and private paid events settle through automated Crypto split settlement (USDT/USDC on Solana, BSC, Base, or Ethereum) and our fiat payment gateway, which automatically splits net ticket proceeds to the host account minus the applicable platform fee and standard processor fee. Direct manual bank transfers are discouraged to prevent disputes.',
  },
  {
    title: '5. Cancellations, Postponements & Refunds',
    body: 'Hosts must set and honor clear refund rules before selling paid tickets. If a paid event is cancelled or materially changed (e.g., venue or date change preventing attendance), the host is responsible for notifying guests immediately via Event Blasts and issuing timely refunds or equivalent reschedules. Sofe Events may suspend future listings for hosts with unresolved refund complaints.',
  },
  {
    title: '6. Prohibited Events & Content',
    body: 'You may not host or promote events involving pyramid/Ponzi schemes, guaranteed-return crypto scams, unlawful financial solicitations, hate speech, harassment, illegal goods, sexually explicit content, impersonation of Sofe Node or partner brands, or unauthorized ticket scalping.',
  },
  {
    title: '7. Attendee Registration Data, Privacy & Marketing Communications',
    body: 'Hosts who collect guest registration responses (such as phone numbers, X/social handles, ETH/SOL wallet addresses, or custom survey answers) may use that data solely to run, verify, and communicate about the specific event the guest registered for. Selling, spamming, or transferring attendee data to unrelated third parties is strictly prohibited. By registering for an event on Sofe Events, guests acknowledge that Sofe Node may send marketing emails about upcoming events and Sofe Node products, which users may unsubscribe from at any time using the unsubscribe link in any email.',
  },
  {
    title: '8. Check-In QR Passes & +5 XP Fair Use',
    body: 'Every attendee must hold a free Sofe Node account to receive a signed QR ticket pass. Checking in via an authorized door scanner awards +5 XP once per event and records a verified attendance badge on the attendee Web3 CV. Fabricating check-ins, self-scanning fake tickets, or farming XP may result in XP reversal and account suspension.',
  },
  {
    title: '9. Modification of Terms',
    body: 'Sofe Node reserves the right to update, amend, or modify these Terms of Use at any time in accordance with applicable regional and international compliance standards, regulatory requirements, or platform improvements. Updated terms become effective upon posting to this page, and continued use of Sofe Events constitutes acceptance of the revised terms.',
  },
];

export default function EventsTermsPage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '6.2rem 1.25rem 5rem' }}>
      <div style={{ maxWidth: 860, margin: '0 auto' }}>
        <Link href="/events" style={{ color: '#FF8A00', fontSize: '0.8rem', fontWeight: 700, textDecoration: 'none' }}>
          ← Back to Sofe Events
        </Link>
        <div style={{ marginTop: '0.8rem', marginBottom: '2rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#10b981', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            Platform Policy
          </div>
          <h1 style={{ fontSize: 'clamp(1.85rem, 4vw, 2.65rem)', fontWeight: 800, margin: '0.35rem 0 0.65rem', lineHeight: 1.15 }}>
            Sofe Events Terms of Use
          </h1>
          <p style={{ color: 'var(--muted)', fontSize: '0.9rem', lineHeight: 1.65 }}>
            Last updated: December 31, 2026 · Applies to all event organizers, check-in staff, and attendees using Sofe Events.
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {SECTIONS.map((s) => (
            <section
              key={s.title}
              style={{
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                borderRadius: 14,
                padding: '1.25rem 1.4rem',
              }}
            >
              <h2 style={{ fontSize: '1.04rem', fontWeight: 800, margin: '0 0 0.45rem', color: 'var(--white)' }}>
                {s.title}
              </h2>
              <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.72, color: 'var(--muted)' }}>
                {s.body}
              </p>
            </section>
          ))}
        </div>

        <div style={{ marginTop: '2rem', padding: '1.2rem 1.4rem', borderRadius: 14, background: 'rgba(20,40,255,0.08)', border: '1px solid rgba(91,140,255,0.3)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
          <span style={{ fontSize: '0.86rem', color: 'var(--white)' }}>
            Questions about Organizer Pro, automated split payouts, or policy enforcement?
          </span>
          <Link href="/contact?topic=events-policy" style={{ padding: '0.55rem 1rem', borderRadius: 9, background: '#1428FF', color: '#fff', fontWeight: 700, fontSize: '0.8rem', textDecoration: 'none' }}>
            Contact Sofe Node →
          </Link>
        </div>
      </div>
    </div>
  );
}
