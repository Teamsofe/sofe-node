import crypto from 'node:crypto';

function getSigningKey() {
  const secret =
    process.env.QUIZ_SIGNING_SECRET ||
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY ||
    process.env.FIREBASE_PRIVATE_KEY ||
    'sofe-local-dev-quiz-secret';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptQuizKey(payload) {
  const key = getSigningKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]).toString('base64url');
}

export function decryptQuizKey(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing quiz token.');
  }
  const key = getSigningKey();
  const raw = Buffer.from(token, 'base64url');
  if (raw.length <= 28) {
    throw new Error('Invalid quiz token.');
  }
  const iv = raw.subarray(0, 12);
  const authTag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  const payload = JSON.parse(decrypted);
  if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
    throw new Error('Quiz session expired. Please generate a new practice quiz.');
  }
  return payload;
}
