/**
 * Idempotent deploy-time migration: moves any legacy public `blog/{slug}.quiz_questions`
 * array into the private `blog/{slug}/quizPool/q1..qN` subcollection (if empty),
 * updates `quiz_pool_count`, and deletes `quiz_questions` from the public parent doc.
 *
 * Usage (run ONLY after deploying the updated Admin CMS & blog quiz code):
 *   node scripts/migrate-blog-quizzes-private.mjs
 *   node scripts/migrate-blog-quizzes-private.mjs --dry-run
 */
import fs from 'node:fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const isDryRun = process.argv.includes('--dry-run');

if (fs.existsSync('.env.local')) {
  const env = fs.readFileSync('.env.local', 'utf8');
  for (const line of env.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0 && !line.trim().startsWith('#')) {
      const k = line.slice(0, idx).trim();
      let v = line.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

let sa = null;
const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_KEY || '').trim();
if (raw.startsWith('{')) {
  sa = JSON.parse(raw);
} else if (raw.includes('BEGIN PRIVATE KEY')) {
  sa = {
    projectId: process.env.FIREBASE_PROJECT_ID || 'sofe-node',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL || '94711284647-compute@developer.gserviceaccount.com',
    privateKey: raw.replace(/\\n/g, '\n'),
  };
} else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
  sa = {
    projectId: process.env.FIREBASE_PROJECT_ID || 'sofe-node',
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
  };
}

initializeApp(
  sa
    ? { credential: cert(sa), projectId: sa.project_id || sa.projectId || 'sofe-node' }
    : { projectId: process.env.FIREBASE_PROJECT_ID || 'sofe-node' }
);

const db = getFirestore();

async function run() {
  const snap = await db.collection('blog').get();
  let migrated = 0;
  let cleanedOnly = 0;
  let skipped = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data() || {};
    const legacy = Array.isArray(data.quiz_questions) ? data.quiz_questions : null;
    if (!legacy) {
      skipped += 1;
      continue;
    }

    const poolRef = docSnap.ref.collection('quizPool');
    const poolSnap = await poolRef.get();

    if (poolSnap.empty && legacy.length > 0) {
      console.log(`${isDryRun ? '[DRY RUN] ' : ''}Migrating ${legacy.length} quiz questions -> blog/${docSnap.id}/quizPool & deleting public field`);
      if (!isDryRun) {
        const batch = db.batch();
        legacy.forEach((q, idx) => {
          batch.set(poolRef.doc(`q${idx + 1}`), {
            id: `q${idx + 1}`,
            questionText: String(q.questionText || q.question || '').trim(),
            options: Array.isArray(q.options) ? q.options.map((o) => String(o).trim()) : [],
            correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : 0,
            explanation: String(q.explanation || '').trim(),
            difficulty: q.difficulty || 'medium',
            order: idx + 1,
            updated_at: FieldValue.serverTimestamp(),
          });
        });
        batch.set(
          docSnap.ref,
          {
            quiz_pool_count: legacy.length,
            quiz_questions: FieldValue.delete(),
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        await batch.commit();
      }
      migrated += 1;
    } else {
      console.log(`${isDryRun ? '[DRY RUN] ' : ''}Deleting redundant public quiz_questions on blog/${docSnap.id} (quizPool already has ${poolSnap.size} docs)`);
      if (!isDryRun) {
        await docSnap.ref.set(
          {
            quiz_pool_count: poolSnap.size || Number(data.quiz_pool_count || 0),
            quiz_questions: FieldValue.delete(),
            updated_at: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      cleanedOnly += 1;
    }
  }

  console.log(`Done. migrated=${migrated}, cleanedOnly=${cleanedOnly}, skipped=${skipped}, total=${snap.size}`);
}

run()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Migration error:', err);
    process.exit(1);
  });
