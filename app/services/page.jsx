import React from 'react';
import Link from 'next/link';

export const metadata = {
  title: 'Our Services — Infrastructure & Talent | Sofe Node',
  description: "Africa's distribution infrastructure for Web3 protocols, ecosystem growth, and world-class blockchain talent.",
};

export default function ServicesPage() {
  return (
    <div className="services-hub-page">
      <style>{`
        .services-hub-page {
          background: var(--black);
          color: var(--white);
          min-height: 100vh;
          font-family: 'Poppins', sans-serif;
          padding: 6rem 1.5rem 5rem;
        }
        .services-hub-inner {
          max-width: 1100px;
          margin: 0 auto;
          text-align: center;
        }
        .services-kicker {
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          color: var(--orange);
          margin-bottom: 0.8rem;
        }
        .services-title {
          font-size: clamp(2.2rem, 5vw, 3.4rem);
          font-weight: 800;
          margin: 0 0 1rem;
          color: var(--white);
          line-height: 1.15;
        }
        .services-sub {
          font-size: 0.95rem;
          color: var(--muted);
          max-width: 640px;
          margin: 0 auto 3.5rem;
          line-height: 1.65;
        }
        .services-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 2rem;
          text-align: left;
        }
        .services-card {
          background: var(--panel);
          border: 1px solid var(--border);
          border-radius: 14px;
          padding: 2.5rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-shadow: 0 12px 36px rgba(0, 0, 0, 0.35);
        }
        .services-card.is-talent { border-color: rgba(20, 40, 255, 0.28); }
        .services-card.is-ecosystem { border-color: rgba(255, 138, 0, 0.28); }
        body.light .services-card {
          box-shadow: 0 10px 28px rgba(15, 23, 42, 0.08);
        }
        .services-card-icon {
          font-size: 2.5rem;
          margin-bottom: 1rem;
        }
        .services-card h2 {
          font-size: 1.4rem;
          font-weight: 800;
          color: var(--white);
          margin: 0 0 0.8rem;
        }
        .services-card p {
          font-size: 0.87rem;
          color: var(--muted);
          line-height: 1.65;
          margin: 0 0 1.5rem;
        }
        .services-list {
          list-style: none;
          padding: 0;
          margin: 0 0 2rem;
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
          font-size: 0.82rem;
          color: var(--soft);
        }
        .services-cta {
          display: inline-block;
          text-align: center;
          color: #fff;
          padding: 0.78rem 1.6rem;
          border-radius: 8px;
          font-weight: 700;
          font-size: 0.86rem;
          text-decoration: none;
          transition: opacity 0.18s ease, transform 0.18s ease;
        }
        .services-cta:hover { opacity: 0.92; transform: translateY(-1px); }
        .services-cta.is-talent { background: #1428FF; }
        .services-cta.is-ecosystem { background: linear-gradient(135deg, #FF8A00, #E07800); }
        @media (max-width: 640px) {
          .services-hub-page { padding: 5.5rem 1rem 3.5rem; }
          .services-card { padding: 1.75rem; }
        }
      `}</style>

      <div className="services-hub-inner">
        <div className="services-kicker">Infrastructure &amp; Growth</div>
        <h1 className="services-title">
          Tailored Services for <span style={{ color: 'var(--blue)' }}>Talents</span> &amp;{' '}
          <span style={{ color: 'var(--orange)' }}>Protocols</span>
        </h1>
        <p className="services-sub">
          Whether you are an ambitious African developer seeking global careers, or a layer-1/layer-2 blockchain protocol seeking deep African distribution, Sofe Node is your gateway.
        </p>

        <div className="services-grid">
          {/* Card 1: For Talents */}
          <div className="services-card is-talent">
            <div>
              <div className="services-card-icon" style={{ color: '#6b8cff' }}>
                <i className="fa-solid fa-graduation-cap" aria-hidden="true" />
              </div>
              <h2>For Emerging Talent</h2>
              <p>
                Master blockchain fundamentals, earn industry-accredited certifications (CBIE), participate in paid protocol bounties, and secure vetted remote Web3 career placements.
              </p>
              <ul className="services-list">
                <li>✓ Subsidized Foundation Course</li>
                <li>✓ 2-Tier Referral Commissions</li>
                <li>✓ Campus Chapter Communities</li>
                <li>✓ Verified On-Chain Credentials</li>
              </ul>
            </div>
            <Link href="/services/talent" className="services-cta is-talent">
              Explore Talent Tracks →
            </Link>
          </div>

          {/* Card 2: For Ecosystems */}
          <div className="services-card is-ecosystem">
            <div>
              <div className="services-card-icon" style={{ color: 'var(--orange)' }}>
                <i className="fa-solid fa-globe" aria-hidden="true" />
              </div>
              <h2>For Ecosystems &amp; Protocols</h2>
              <p>
                Tap into Africa&apos;s fastest-growing on-chain consumer base. We handle physical university tours, developer hackathons, campus node distribution, and verified protocol integration.
              </p>
              <ul className="services-list">
                <li>✓ Blockchain Campus Experience (BCE) Tour</li>
                <li>✓ Post Bounties &amp; Grants to 10k+ Builders</li>
                <li>✓ Campus Ambassador Node Network</li>
                <li>✓ Regulatory &amp; Localized Market Strategy</li>
              </ul>
            </div>
            <Link href="/ecosystem" className="services-cta is-ecosystem">
              Scale in Africa →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
