import React from 'react';
import Link from 'next/link';
import EventGallery from '@/components/EventGallery';
import EventsHubClient from '@/components/EventsHubClient';
import EventsPricingSection from '@/components/EventsPricingSection';
import { adminDb } from '@/lib/firebaseAdmin';
import { isTopSofeEvent, sanitizePublicEvent } from '@/lib/eventsHelper';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';

export const dynamic = 'force-dynamic';

const EVENTS_TITLE = 'Sofe Node Events | Host & Discover Web3 & Tech Events';
const EVENTS_DESC =
  'Join or host African Web3 and tech events on Sofe Node. Enjoy low-fee ticketing, QR door check-ins, and verified Web3 CV badges that prove your network.';

export const metadata = {
  title: { absolute: EVENTS_TITLE },
  description: EVENTS_DESC,
  alternates: { canonical: canonicalUrl('/events') },
  openGraph: {
    title: EVENTS_TITLE,
    description: EVENTS_DESC,
    url: canonicalUrl('/events'),
    siteName: 'Sofe Node Events',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    site: '@SofeNode',
    title: EVENTS_TITLE,
    description: EVENTS_DESC,
  },
};

function buildEventJsonLd(ev) {
  const attendanceMode =
    ev.venue_type === 'online'
      ? 'https://schema.org/OnlineEventAttendanceMode'
      : ev.venue_type === 'hybrid'
        ? 'https://schema.org/MixedEventAttendanceMode'
        : 'https://schema.org/OfflineEventAttendanceMode';

  const eventUrl = canonicalUrl(`/events/${ev.slug}`);
  const location =
    ev.venue_type === 'online'
      ? { '@type': 'VirtualLocation', url: eventUrl }
      : {
          '@type': 'Place',
          name: ev.venue_name || ev.city || 'Nigeria',
          address: {
            '@type': 'PostalAddress',
            streetAddress: ev.venue_address || undefined,
            addressLocality: ev.city || 'Lagos',
            addressCountry: ev.country || 'NG',
          },
        };

  return {
    '@type': 'Event',
    name: ev.title,
    description: ev.tagline || ev.description?.slice(0, 220) || EVENTS_DESC,
    startDate: ev.start_at || undefined,
    endDate: ev.end_at || ev.start_at || undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: attendanceMode,
    location,
    image: ev.cover_image
      ? [ev.cover_image.startsWith('http') ? ev.cover_image : `${SITE_URL}${ev.cover_image}`]
      : undefined,
    organizer: {
      '@type': 'Organization',
      name: ev.host_name || 'Sofe Node',
      url: SITE_URL,
    },
    offers: {
      '@type': 'Offer',
      url: eventUrl,
      price: ev.is_free ? 0 : ev.min_price_ngn,
      priceCurrency: 'NGN',
      availability: 'https://schema.org/InStock',
    },
  };
}

async function getInitialUpcomingEvents() {
  try {
    const snap = await adminDb.collection('events').limit(100).get();
    const liveCutoffMs = Date.now() - 6 * 60 * 60 * 1000;
    return snap.docs
      .map((d) => sanitizePublicEvent(d.id, d.data() || {}))
      .filter((ev) => {
        if (ev.status !== 'published' || ev.visibility === 'private') return false;
        const t = ev.end_at ? new Date(ev.end_at).getTime() : ev.start_at ? new Date(ev.start_at).getTime() : 0;
        return t === 0 || t >= liveCutoffMs;
      })
      .sort((a, b) => {
        const aTop = isTopSofeEvent(a);
        const bTop = isTopSofeEvent(b);
        if (aTop !== bTop) return aTop ? -1 : 1;
        return new Date(a.start_at || 0).getTime() - new Date(b.start_at || 0).getTime();
      });
  } catch (err) {
    console.warn('[events/page] initial load skipped:', err?.message || err);
    return [];
  }
}

export default async function EventsPage() {
  const initialEvents = await getInitialUpcomingEvents();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: EVENTS_TITLE,
    description: EVENTS_DESC,
    url: canonicalUrl('/events'),
    itemListElement: initialEvents.slice(0, 25).map((ev, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      item: buildEventJsonLd(ev),
    })),
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)', paddingTop: '4.6rem' }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* 1. Upcoming Events Hub */}
      <EventsHubClient initialEvents={initialEvents} />

      {/* 2. Past Events Gallery (Above Pricing) */}
      <EventGallery
        variant="full"
        tag="IRL Track Record"
        title="Moments From Our "
        titleAccent="Past Events"
        subtitle="From 800+ attendee Web3 campus invasions for global exchanges to our annual Blockchain Career Expo — click any photo to inspect full screen."
      />

      {/* 3. Transparent Pricing Section (#events-pricing) */}
      <EventsPricingSection />

      {/* 4. Enterprise Activation CTA */}
      <section style={{ padding: '1rem 1.5rem 5rem', maxWidth: 960, margin: '0 auto' }}>
        <div
          style={{
            background: 'var(--panel)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: '2.5rem 2rem',
            textAlign: 'center',
          }}
        >
          <h3 style={{ fontSize: '1.45rem', fontWeight: 800, marginBottom: '0.6rem', color: 'var(--white)' }}>
            Want Sofe Node to Run Your Next Campus Activation or Expo?
          </h3>
          <p style={{ color: 'var(--muted)', maxWidth: 580, margin: '0 auto 1.5rem', fontSize: '0.92rem', lineHeight: 1.6 }}>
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
