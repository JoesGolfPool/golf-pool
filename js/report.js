// Records errors for the admin's Support tab. Loaded before each page's own code, so that a page
// which fails to load is still heard from. It uses nothing that could itself be broken, and never throws.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// The last three are a lost connection, which phones on a course have all the time.
const NOISE = /^(script error\.?|resizeobserver loop)|failed to fetch|load failed|networkerror/i;

export const pageName = path => /\/(admin|pick)\.html$/.exec(path)?.[1] ?? 'board';

// Keep the file and line of a stack; drop the rest of each address.
const fileOnly = text => text.replace(/https?:\/\/[^\s)]+\/([\w-]+\.js)(\?[^\s):]*)?/g, '$1');

export function createReporter({ page, send }) {
  const seen = new Set();
  return async function report(error) {
    try {
      const message = String(error?.message ?? error ?? '');
      if (!message || NOISE.test(message) || seen.has(message) || seen.size >= 10) return;
      seen.add(message);
      const detail = error?.stack ?? [error?.code, error?.details].filter(Boolean).join(' ');
      await send({ p_source: page, p_message: message, p_detail: fileOnly(String(detail)) });
    } catch {
      // Recording a failure must not cause another.
    }
  };
}

const post = body => fetch(`${SUPABASE_URL}/rest/v1/rpc/log_error`, {
  method: 'POST', keepalive: true,
  headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// Nothing is recorded from a local copy: it would fill the real log with test noise.
const live = typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(location.hostname);
export const report = live ? createReporter({ page: pageName(location.pathname), send: post }) : async () => {};

if (live) {
  // "true" also catches a script file that would not load, which does not bubble.
  window.addEventListener('error', e => report(e.target?.src
    ? `could not load ${e.target.src.split('/').pop().split('?')[0]}`
    : e.error ?? e.message), true);
  window.addEventListener('unhandledrejection', e => report(e.reason));
}

// What the screen could only call "Something went wrong" is worth recording; a known refusal is not.
export const unexplained = said => said.startsWith('Something went wrong');
