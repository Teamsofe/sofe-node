import Link from 'next/link';
import { MEDIA_KIT_PACKAGES } from '@/lib/sprint3Data';
import { canonicalUrl } from '@/lib/siteUrl';

export const metadata = {
  title: 'Advertise & Enterprise Media Kit | Sofe Node',
  description:
    'Partner with Sofe Node to sponsor African Web3 bounty tracks, technical deep dives, campus workshops (BCE), and curated builder newsletters.',
  alternates: { canonical: canonicalUrl('/advertise') },
};

export default function AdvertiseMediaKitPage() {
  return (
    <main style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', padding: '8.5rem 1.25rem 5rem' }}>
      <div style={{ maxWidth: 1080, margin: '0 auto' }}>
        <header style={{ textAlign: 'center', marginBottom: '2.75rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--orange)', marginBottom: '0.6rem' }}>
            B2B Ecosystem Partnerships &amp; Media Kit
          </div>
          <h1 style={{ fontSize: 'clamp(1.95rem, 4.5vw, 3rem)', fontWeight: 800, lineHeight: 1.15, color: 'var(--white)', marginBottom: '0.85rem', textWrap: 'balance' }}>
            Reach Verified African <span style={{ color: 'var(--orange)' }}>Web3 Builders &amp; Talent</span>
          </h1>
          <p style={{ fontSize: '0.96rem', color: 'var(--muted)', maxWidth: 660, margin: '0 auto', lineHeight: 1.65, textWrap: 'pretty' }}>
            Partner transparently across protocol bounties, educational deep dives, campus activations, and developer newsletters — governed by strict sponsored disclosure standards.
          </p>
        </header>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.25rem', marginBottom: '2.75rem' }}>
          {MEDIA_KIT_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              style={{
                background: 'var(--panel)',
                border: '1px solid var(--border)',
                borderRadius: 16,
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '1rem',
              }}
            >
              <div>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--blue)', background: 'var(--blue-dim)', padding: '0.24rem 0.65rem', borderRadius: 999 }}>
                  {pkg.badge}
                </span>
                <h2 style={{ fontSize: '1.18rem', fontWeight: 800, color: 'var(--white)', margin: '0.75rem 0 0.4rem' }}>
                  {pkg.title}
                </h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--orange)', fontWeight: 600, marginBottom: '0.85rem' }}>
                  Best for: {pkg.idealFor}
                </p>
                <ul style={{ paddingLeft: '1.15rem', margin: 0, display: 'grid', gap: '0.45rem', color: 'var(--muted)', fontSize: '0.85rem', lineHeight: 1.55 }}>
                  {pkg.deliverables.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
              <Link href="/contact" className="btn-primary" style={{ textAlign: 'center', fontSize: '0.82rem', padding: '0.68rem 1rem' }}>
                Request Custom Campaign Proposal &rarr;
              </Link>
            </div>
          ))}
        </section>

        <section style={{ background: 'var(--deep)', border: '1px solid rgba(20,40,255,0.28)', borderRadius: 16, padding: '1.6rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ maxWidth: 640 }}>
            <h2 style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--white)', margin: '0 0 0.35rem' }}>
              Transparency &amp; Editorial Disclosure Commitment
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--muted)', lineHeight: 1.6, margin: 0 }}>
              Every commercial spotlight carries an explicit Sponsored Disclosure header and <code>rel=&quot;sponsored&quot;</code> link attributes in full compliance with search engine and AdSense standards.
            </p>
          </div>
          <Link href="/editorial-guidelines" className="btn-outline" style={{ fontSize: '0.82rem', padding: '0.65rem 1.1rem' }}>
            Read Editorial Standards &rarr;
          </Link>
        </section>
      </div>
    </main>
  );
}
