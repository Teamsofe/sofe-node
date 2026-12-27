const COURSE_PREFIX = 'sofe_offline_course_v1_';
const SUMMARY_PREFIX = 'sofe_offline_summary_v1_';

function isBrowserStorageAvailable() {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function safeSetItem(key, valueObj) {
  if (!isBrowserStorageAvailable()) return;
  const serialized = JSON.stringify(valueObj);
  try {
    window.localStorage.setItem(key, serialized);
  } catch {
    // Evict oldest offline entries if storage quota is tight
    try {
      const keys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && (k.startsWith(SUMMARY_PREFIX) || k.startsWith(COURSE_PREFIX))) {
          keys.push(k);
        }
      }
      if (keys.length > 0) {
        window.localStorage.removeItem(keys[0]);
        window.localStorage.setItem(key, serialized);
      }
    } catch {
      // Ignore quota errors silently
    }
  }
}

function safeGetItem(key) {
  if (!isBrowserStorageAvailable()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveOfflineCourseSnapshot(courseId, payload) {
  if (!courseId || !payload) return;
  safeSetItem(`${COURSE_PREFIX}${courseId}`, {
    ...payload,
    cachedAt: Date.now(),
  });
}

export function getOfflineCourseSnapshot(courseId) {
  if (!courseId) return null;
  return safeGetItem(`${COURSE_PREFIX}${courseId}`);
}

export function saveOfflineSummary(lessonId, courseId, summaryPayload) {
  if (!lessonId || !summaryPayload?.summary) return;
  safeSetItem(`${SUMMARY_PREFIX}${courseId || 'foundation'}_${lessonId}`, {
    ...summaryPayload,
    cachedAt: Date.now(),
  });
}

export function getOfflineSummary(lessonId, courseId) {
  if (!lessonId) return null;
  return safeGetItem(`${SUMMARY_PREFIX}${courseId || 'foundation'}_${lessonId}`);
}
