import Link from 'next/link';
import { canonicalUrl } from '@/lib/siteUrl';

export const metadata = {
  title: 'Terms of Service',
  description:
    'Terms governing Sofe Node Web3 courses, certifications, campus chapters, bounties, XP rewards, and platform usage.',
  alternates: { canonical: canonicalUrl('/terms') },
};

const cardStyle = {
  background: 'var(--panel)',
  border: '1px solid var(--border)',
  borderRadius: '14px',
  padding: 'clamp(1.25rem, 3vw, 2.25rem)',
  marginBottom: '1.5rem',
};

const h2Style = {
  fontSize: '1.25rem',
  fontWeight: 700,
  color: 'var(--white)',
  marginBottom: '0.75rem',
  textWrap: 'balance',
};

const pStyle = {
  color: 'var(--muted)',
  fontSize: '0.94rem',
  lineHeight: 1.75,
  marginBottom: '0.9rem',
  textWrap: 'pretty',
};

export default function TermsPage() {
  return (
    <article
      style={{
        maxWidth: '820px',
        margin: '0 auto',
        padding: '8rem 1.25rem 5rem',
      }}
    >
      <header style={{ marginBottom: '2.25rem' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.12em',
            textTransform: 'uppercase',
            color: 'var(--blue)',
            marginBottom: '0.75rem',
          }}
        >
          <i className="fa-solid fa-file-contract" aria-hidden="true" /> Platform Agreement
        </div>
        <h1
          style={{
            fontSize: 'clamp(1.9rem, 4vw, 2.75rem)',
            fontWeight: 800,
            lineHeight: 1.15,
            color: 'var(--white)',
            marginBottom: '0.75rem',
            textWrap: 'balance',
          }}
        >
          Terms of Service
        </h1>
        <p style={pStyle}>
          Effective Date: December 27, 2026 &middot; Applicable to all learners, authors, partners, and visitors on Sofe Node.
        </p>
      </header>

      <section style={cardStyle}>
        <h2 style={h2Style}>1. Educational Purpose &amp; Financial Disclaimer</h2>
        <p style={pStyle}>
          All articles, briefings, tutorials, and Academy curricula published on Sofe Node are strictly for educational and informational purposes. Nothing on Sofe Node constitutes financial, legal, tax, or investment advice. Always conduct independent research and practice wallet security hygiene before interacting with blockchain protocols.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>2. Learner Accounts, XP Integrity &amp; Vouchers</h2>
        <p style={pStyle}>
          Accounts are strictly individual. Automated farming, multi-account referral abuse, quiz bypass attempts, or fake social-share submissions result in forfeiture of XP, leaderboard eligibility, tuition vouchers, and withdrawal privileges. Rewarded payouts require completing foundational prerequisites where specified in the dashboard.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>3. Affiliate Program &amp; Protocol Bounties</h2>
        <p style={pStyle}>
          Affiliate tiers (Newbie, Affiliate, Ambassador) and bounty payouts apply solely to verified, genuine enrolments or accepted deliverables meeting published acceptance criteria. Sofe Group reserves the right to audit transactions before settlement or disbursement.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>4. Intellectual Property &amp; Contact</h2>
        <p style={pStyle}>
          Course videos, research briefs, and Sofe Node trademarks remain the intellectual property of Sofe Group Limited unless explicitly licensed otherwise. For legal questions or takedown notices, see our{' '}
          <Link href="/editorial-guidelines" style={{ color: 'var(--blue)', fontWeight: 600 }}>Editorial Guidelines</Link> or contact{' '}
          <a href="mailto:info@node.sofegroup.com" style={{ color: 'var(--blue)', fontWeight: 600 }}>
            info@node.sofegroup.com
          </a>.
        </p>
      </section>
    </article>
  );
}
