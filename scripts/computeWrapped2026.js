/**
 * Computes the ecosystem-wide 2026 Sofian Wrapped benchmark snapshot
 * and persists it to Firestore `settings/wrapped_2026`.
 *
 * Run: node --env-file=.env.local scripts/computeWrapped2026.js
 */
import { createRequire } from 'module';
import { computeEcosystemBenchmarks } from '../lib/wrapped2026.js';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');

if (!admin.apps.length) {
  const privateKey = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').replace(/\\n/g, '\n');
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID || 'sofe-node',
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey,
    }),
    projectId: process.env.FIREBASE_PROJECT_ID || 'sofe-node',
  });
}

const db = admin.firestore();

async function main() {
  console.log('📊 Computing 2026 Sofian Wrapped ecosystem benchmarks...');

  const [usersSnap, xpSnap, subsSnap, enrolSnap, mpSnap, refsSnap, wtxSnap, commsSnap, bountySnap] =
    await Promise.all([
      db.collection('users').get(),
      db.collection('xp').get(),
      db.collection('session_submissions').get(),
      db.collection('enrolments').get(),
      db.collection('module_progress').get(),
      db.collection('referrals').get(),
      db.collection('wallet_transactions').get(),
      db.collection('commissions').get(),
      db.collection('bounty_earnings').get(),
    ]);

  const benchmarks = computeEcosystemBenchmarks({
    usersDocs: usersSnap.docs,
    xpDocs: xpSnap.docs,
    subsDocs: subsSnap.docs,
    enrolDocs: enrolSnap.docs,
    mpDocs: mpSnap.docs,
    refsDocs: refsSnap.docs,
    wtxDocs: wtxSnap.docs,
    commsDocs: commsSnap.docs,
    bountyDocs: bountySnap.docs,
  });

  await db.collection('settings').doc('wrapped_2026').set(benchmarks, { merge: true });

  console.log('✅ Saved settings/wrapped_2026:');
  console.log({
    totalSofians: benchmarks.totalSofians,
    totalEcosystemXp: benchmarks.totalEcosystemXp,
    totalDailyClaims2026: benchmarks.totalDailyClaims2026,
    totalReferrals2026: benchmarks.totalReferrals2026,
    totalRewardsNgn: benchmarks.totalRewardsNgn,
    topMonthLabel: benchmarks.topMonthLabel,
    topNodeName: benchmarks.topNodeName,
  });
}

main().catch((err) => {
  console.error('❌ Failed to compute Wrapped 2026 benchmarks:', err);
  process.exit(1);
});
