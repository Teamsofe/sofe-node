export const DRIVE_FILE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

export function parseDriveIdParam(raw = '') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\.(?:jpe?g|png|webp|gif|avif)$/i, '');
  return DRIVE_FILE_ID_RE.test(cleaned) ? cleaned : '';
}

export async function fetchDriveImageResponse(rawId, { headOnly = false } = {}) {
  const id = parseDriveIdParam(rawId);
  if (!id) {
    return new Response(JSON.stringify({ error: 'Invalid Google Drive file id.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoded = encodeURIComponent(id);
  const candidates = [
    `https://drive.google.com/thumbnail?id=${encoded}&sz=w1600`,
    `https://lh3.googleusercontent.com/d/${encoded}=w1600`,
    `https://drive.google.com/uc?export=download&id=${encoded}`,
  ];

  for (const upstream of candidates) {
    try {
      const res = await fetch(upstream, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SofeNodeImageProxy/1.0)',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });
      if (!res.ok) continue;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) continue;

      const bytes = await res.arrayBuffer();
      if (!bytes || bytes.byteLength === 0) continue;

      return new Response(headOnly ? null : bytes, {
        status: 200,
        headers: {
          'Content-Type': contentType.split(';')[0].trim(),
          'Content-Length': String(bytes.byteLength),
          'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (_) {
      // Try next upstream URL
    }
  }

  return new Response(
    JSON.stringify({
      error: 'Could not load image from Google Drive. Ensure the file is shared as "Anyone with the link → Viewer".',
    }),
    {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    }
  );
}
