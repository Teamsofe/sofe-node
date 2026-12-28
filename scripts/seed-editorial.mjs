import nextEnv from '@next/env';
import { adminDb, FieldValue } from '../lib/firebaseAdmin.js';
import { seedAllEditorialContent } from '../lib/seedEditorialContent.js';

nextEnv.loadEnvConfig(process.cwd());

const summary = await seedAllEditorialContent({
  adminDb,
  FieldValue,
  actorUid: 'cli_seed',
});

console.log('Seed summary:', JSON.stringify(summary, null, 2));
