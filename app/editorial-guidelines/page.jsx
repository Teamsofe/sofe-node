import Link from 'next/link';
import { canonicalUrl } from '@/lib/siteUrl';

export const metadata = {
  title: 'Editorial & Sponsored Content Guidelines',
  description:
    'Sofe Node newsroom standards covering accuracy, primary-source verification, author disclosures, sponsored tagging, and public corrections.',
  alternates: { canonical: canonicalUrl('/editorial-guidelines') },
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

export default function EditorialGuidelinesPage() {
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
          <i className="fa-solid fa-pen-nib" aria-hidden="true" /> Newsroom Standards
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
          Editorial &amp; Sponsored Guidelines
        </h1>
        <p style={pStyle}>
          How Sofe Node ensures institutional journalism integrity, African builder context, and commercial transparency.
        </p>
      </header>

      <section style={cardStyle}>
        <h2 style={h2Style}>1. Original Value &amp; The Sofe Node Perspective</h2>
        <p style={pStyle}>
          We do not republish thin syndicated press releases or unverified social rumors. Every daily briefing and deep dive includes verified source context alongside an original <strong>Sofe Node Perspective</strong> explaining practical security, regulatory, or builder implications for African Web3 participants.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>2. Author Authority &amp; Conflict Disclosures</h2>
        <p style={pStyle}>
          Every article displays a named byline, editorial role, biography, and conflict-of-interest notice. Writers must disclose any advisory relationship, token grant, or bounty affiliation tied to protocols covered in analytical articles.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>3. Sponsored Content &amp; Outbound Links</h2>
        <p style={pStyle}>
          Commercial partner announcements and sponsored ecosystem spotlights are visibly labeled with a <strong>Sponsored Disclosure</strong> banner at the top of the article, isolated from educational beginner primers, and tagged with <code>rel=&quot;sponsored noopener noreferrer&quot;</code> on partner outbound links.
        </p>
      </section>

      <section style={cardStyle}>
        <h2 style={h2Style}>4. Immutable Timestamps &amp; Corrections Policy</h2>
        <p style={pStyle}>
          Articles display original publication timestamps alongside last-updated dates. Material factual errors are corrected promptly and documented publicly inside each article&apos;s Correction Log. To report an inaccuracy, write to{' '}
          <a href="mailto:info@node.sofegroup.com" style={{ color: 'var(--blue)', fontWeight: 600 }}>
            info@node.sofegroup.com
          </a>{' '}
          or visit <Link href="/contact" style={{ color: 'var(--blue)', fontWeight: 600 }}>Contact</Link>.
        </p>
      </section>
    </article>
  );
}
