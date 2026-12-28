export const dynamic = 'force-dynamic';

const FILE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const id = String(searchParams.get('id') || '').trim();

  if (!FILE_ID_RE.test(id)) {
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

      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': contentType.split(';')[0].trim(),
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
