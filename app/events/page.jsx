import React from 'react';
import Link from 'next/link';
import EventGallery from '@/components/EventGallery';

export const metadata = {
  title: 'Events & Past Activations | Sofe Node',
  description: 'Explore Web3 brand activations, campus meetups, conferences, and technical workshops hosted by Sofe Node across Africa.',
};

export default function EventsPage() {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--navy, #080E1A)', color: 'var(--white, #fff)', paddingTop: '6rem' }}>
      {/* Hero */}
      <section
        style={{
          padding: '3rem 1.5rem 1.5rem',
          maxWidth: 1200,
          margin: '0 auto',
          textAlign: 'center',
        }}
      >
        <div className="section-tag" style={{ display: 'inline-block', marginBottom: '0.85rem' }}>
          IRL Track Record
        </div>
        <h1 style={{ fontSize: 'clamp(2.1rem, 4.5vw, 3.3rem)', fontWeight: 800, lineHeight: 1.15, marginBottom: '1rem' }}>
          Hosted Events &amp; <span style={{ color: 'var(--orange, #FF8A00)' }}>Campus Activations</span>
        </h1>
        <p style={{ fontSize: '1rem', color: 'var(--muted, rgba(200,215,240,0.72))', maxWidth: 680, margin: '0 auto', lineHeight: 1.65 }}>
          From 800+ attendee Web3 campus invasions for global exchanges to our annual Blockchain Career Expo — see how Sofe Node builds real-world adoption on the ground.
        </p>
      </section>

      {/* Full Filterable Gallery */}
      <EventGallery
        variant="full"
        tag="Event Archive"
        title="Moments From Our "
        titleAccent="Events"
        subtitle="Click any photo to inspect full screen. Filter by brand activations, conferences, or hands-on seminars."
      />

      {/* Host With Us CTA */}
      <section style={{ padding: '2rem 1.5rem 5rem', maxWidth: 960, margin: '0 auto' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(20,40,255,0.14), rgba(255,138,0,0.10))',
            border: '1px solid rgba(20,40,255,0.3)',
            borderRadius: 16,
            padding: '2.5rem 2rem',
            textAlign: 'center',
          }}
        >
          <h3 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '0.6rem' }}>
            Want to Host a Campus Activation or Sponsor Our Next Expo?
          </h3>
          <p style={{ color: 'var(--muted, rgba(200,215,240,0.75))', maxWidth: 580, margin: '0 auto 1.5rem', fontSize: '0.92rem', lineHeight: 1.6 }}>
            Plug your protocol into our university node network across Nigeria for IRL workshops, hackathons, and verified user onboarding.
          </p>
          <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/for-ecosystems" className="btn-primary" style={{ textDecoration: 'none' }}>
              Partner With Sofe Node &rarr;
            </Link>
            <Link href="/bce" className="btn-outline" style={{ textDecoration: 'none' }}>
              Explore Blockchain Career Expo
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
