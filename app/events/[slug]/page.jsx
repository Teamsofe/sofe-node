import React, { Suspense } from 'react';
import { adminDb } from '@/lib/firebaseAdmin';
import { sanitizePublicEvent } from '@/lib/eventsHelper';
import { canonicalUrl, SITE_URL } from '@/lib/siteUrl';
import EventDetailClient from '@/components/EventDetailClient';

export const dynamic = 'force-dynamic';

async function loadEvent(slug) {
  try {
    const clean = decodeURIComponent(String(slug || '')).trim().toLowerCase();
    const docSnap = await adminDb.collection('events').doc(clean).get();
    if (!docSnap.exists) return null;
    return sanitizePublicEvent(docSnap.id, docSnap.data() || {});
  } catch (err) {
    console.warn('[events/[slug]] load error:', err?.message || err);
    return null;
  }
}

export async function generateMetadata({ params }) {
  const ev = await loadEvent(params?.slug);
  if (!ev) {
    return { title: 'Event Not Found | Sofe Events' };
  }
  return {
    title: `${ev.title} | Sofe Events`,
    description: ev.tagline || `RSVP for ${ev.title} on Sofe Events. Get an instant QR ticket pass and earn +5 XP on check-in.`,
    robots: ev.visibility === 'private' ? { index: false, follow: false } : undefined,
    openGraph: {
      title: ev.title,
      description: ev.tagline || `Join ${ev.title} hosted by ${ev.host_name}.`,
      images: ev.cover_image ? [{ url: ev.cover_image }] : undefined,
    },
  };
}

export default async function EventDetailPage({ params }) {
  const initialEvent = await loadEvent(params?.slug);
  const eventJsonLd =
    initialEvent && initialEvent.visibility !== 'private'
      ? {
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: initialEvent.title,
          description: initialEvent.tagline || initialEvent.description?.slice(0, 220) || '',
          startDate: initialEvent.start_at || undefined,
          endDate: initialEvent.end_at || initialEvent.start_at || undefined,
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode:
            initialEvent.venue_type === 'online'
              ? 'https://schema.org/OnlineEventAttendanceMode'
              : initialEvent.venue_type === 'hybrid'
                ? 'https://schema.org/MixedEventAttendanceMode'
                : 'https://schema.org/OfflineEventAttendanceMode',
          location:
            initialEvent.venue_type === 'online'
              ? { '@type': 'VirtualLocation', url: canonicalUrl(`/events/${initialEvent.slug}`) }
              : {
                  '@type': 'Place',
                  name: initialEvent.venue_name || initialEvent.city || 'Nigeria',
                  address: {
                    '@type': 'PostalAddress',
                    streetAddress: initialEvent.venue_address || undefined,
                    addressLocality: initialEvent.city || 'Lagos',
                    addressCountry: initialEvent.country || 'NG',
                  },
                },
          image: initialEvent.cover_image
            ? [initialEvent.cover_image.startsWith('http') ? initialEvent.cover_image : `${SITE_URL}${initialEvent.cover_image}`]
            : undefined,
          organizer: {
            '@type': 'Organization',
            name: initialEvent.host_name || 'Sofe Node',
            url: SITE_URL,
          },
          offers: {
            '@type': 'Offer',
            url: canonicalUrl(`/events/${initialEvent.slug}`),
            price: initialEvent.is_free ? 0 : initialEvent.min_price_ngn,
            priceCurrency: 'NGN',
            availability: 'https://schema.org/InStock',
          },
        }
      : null;

  return (
    <div style={{ minHeight: '100vh', background: 'var(--black)', color: 'var(--white)' }}>
      {eventJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(eventJsonLd).replace(/</g, '\\u003c'),
          }}
        />
      )}
      <Suspense fallback={<div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>Loading event...</div>}>
        <EventDetailClient slug={params?.slug} initialEvent={initialEvent} />
      </Suspense>
    </div>
  );
}
