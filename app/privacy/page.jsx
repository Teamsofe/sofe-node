import Link from 'next/link';
import { canonicalUrl } from '@/lib/siteUrl';

export const metadata = {
  title: 'Privacy & Cookie Policy',
  description:
    'How Sofe Node collects, secures, and uses learner data, analytics, cookies, and Google advertising technologies.',
  alternates: { canonical: canonicalUrl('/privacy') },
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

export default function PrivacyPage() {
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
            color: 'var(--orange)',
            marginBottom: '0.75rem',
          }}
        >
          <i className="fa-solid fa-shield-halved" aria-hidden="true" /> Legal &amp; Compliance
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
          Privacy &amp; Cookie Policy
        </h1>
        <p style={pStyle}>
          Effective Date: December 27, 2026 &middot; Operated by Sofe Group (Sofe Node,{' '}
          <code>node.sofegroup.com</code>).
        </p>
      </header>

      <section style={cardStyle}>
        <h2 style={h2Style}>1. Information We Collect</h2>
        <p style={pStyle}>
          When you register for a Sofian account, enroll in courses, submit assignments or bounties, or interact with our portal, we collect information you provide directly—such as your name, email address, campus chapter affiliation, public social handles, quiz progress, and (where applicable for payouts) verified settlement details.
        </p>
        <p style={pStyle}>
          We also record aggregate, privacy-respecting page telemetry (page path categories and mobile/desktop device type rolled up by date in WAT) to improve educational content delivery across African networks.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>2. How We Use Your Data</h2>
        <p style={pStyle}>
          We use collected data strictly to authenticate learners via Firebase Authentication, track course completion and certificate verification, administer XP streaks and merit-based rewards, process legitimate course or bounty payouts via authorized payment partners (Paystack and Sofe Group Crypto Checkout), and protect platform integrity against abuse.
        </p>
      </section>

      <section id="cookies" style={cardStyle}>
        <h2 style={h2Style}>3. Cookies, Google AdSense &amp; Personalized Advertising</h2>
        <p style={pStyle}>
          Sofe Node uses essential first-party browser storage and cookies to remember your light/dark theme preference, keep you signed in securely, and cache offline reading navigation where supported.
        </p>
        <p style={pStyle}>
          <strong>Third-Party Vendors &amp; Google Advertising Cookies:</strong> On eligible public editorial pages, third-party vendors, including Google, use cookies to serve ads based on a user&apos;s prior visits to this website or other websites. Google&apos;s use of advertising cookies enables it and its partners to serve ads to users based on their visit to Sofe Node and/or other sites on the Internet.
        </p>
        <p style={pStyle}>
          Users may opt out of personalized advertising by visiting{' '}
          <a
            href="https://myadcenter.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--blue)', fontWeight: 600 }}
          >
            Google Ads Settings (My Ad Center)
          </a>{' '}
          or via{' '}
          <a
            href="https://www.aboutads.info/choices/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--blue)', fontWeight: 600 }}
          >
            aboutads.info
          </a>
          . AdSense programmatic units are strictly excluded from sign-in, admin, checkout, and active exam screens.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>4. Data Protection, Retention &amp; Your Rights</h2>
        <p style={pStyle}>
          Learner data is stored using Google Cloud Firestore and Firebase Security Rules enforcing role-based access controls and encrypted HTTPS transport. You may request access to, correction of, or deletion of your personal account records at any time by contacting{' '}
          <a href="mailto:info@node.sofegroup.com" style={{ color: 'var(--blue)', fontWeight: 600 }}>
            info@node.sofegroup.com
          </a>{' '}
          or submitting a request on our <Link href="/contact" style={{ color: 'var(--blue)', fontWeight: 600 }}>Contact page</Link>.
        </p>
      </section>
    </article>
  );
}
