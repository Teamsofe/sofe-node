import { fetchDriveImageResponse } from '@/lib/driveImageProxy';

export const dynamic = 'force-dynamic';

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  return fetchDriveImageResponse(searchParams.get('id'), { headOnly: false });
}

export async function HEAD(req) {
  const { searchParams } = new URL(req.url);
  return fetchDriveImageResponse(searchParams.get('id'), { headOnly: true });
}
