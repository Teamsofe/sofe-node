import { fetchDriveImageResponse } from '@/lib/driveImageProxy';

export const dynamic = 'force-dynamic';

export async function GET(_req, { params }) {
  return fetchDriveImageResponse(params?.id, { headOnly: false });
}

export async function HEAD(_req, { params }) {
  return fetchDriveImageResponse(params?.id, { headOnly: true });
}
