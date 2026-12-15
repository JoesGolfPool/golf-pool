// Redeploys the site when GitHub Pages serves a published file as empty or missing, and fails the
// job (which GitHub emails about) when the database, send function or timer stops answering.
// Runs from .github/workflows/site-check.yml in the public site repo; a copy lives there as .github/site-check.mjs.
import { execFileSync } from 'node:child_process';
import { statSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Each encoding is cached separately, and one can be empty while the other is fine.
const ENCODINGS = ['identity', 'gzip'];

export async function findEmpty(files, base, fetchFn = fetch) {
  const bad = [];
  for (const { path, size } of files) {
    for (const encoding of ENCODINGS) {
      try {
        const res = await fetchFn(`${base}/${path}`, { headers: { 'accept-encoding': encoding }, signal: AbortSignal.timeout(20000) });
        const got = (await res.arrayBuffer()).byteLength;
        // A different non-zero size is just an older copy during a deploy.
        if (res.status >= 400 || (size > 0 && got === 0)) bad.push({ path, encoding, status: res.status, got });
      } catch {
        // An unreachable server is not something a redeploy fixes.
      }
    }
  }
  return bad;
}

export async function runCheck({ files, base, fetchFn = fetch, redeploy, force = false, log = console.log }) {
  const bad = await findEmpty(files, base, fetchFn);
  for (const b of bad) log(`Empty or missing: ${b.path} (${b.encoding}), status ${b.status}, ${b.got} bytes`);
  if (!bad.length) log(`All ${files.length} files are being served.`);
  if (bad.length || force) {
    await redeploy();
    log('Redeploy requested.');
  }
  return bad;
}

export function readConfig(text) {
  const read = name => text.match(new RegExp(`${name} = '([^']+)'`))?.[1];
  const found = { supabaseUrl: read('SUPABASE_URL'), key: read('SUPABASE_KEY') };
  if (!found.supabaseUrl || !found.key) throw new Error('js/config.js has no server address or key');
  return found;
}

// The one check that does not depend on the app's own email working.
export async function checkHealth({ supabaseUrl, key, fetchFn = fetch, fail = false }) {
  const problems = fail ? ['Test failure asked for from the Actions tab.'] : [];
  const ask = (path, options) => fetchFn(`${supabaseUrl}${path}`, { ...options, signal: AbortSignal.timeout(20000) });
  try {
    const res = await ask('/functions/v1/send-email', { method: 'OPTIONS' });
    if (res.status !== 200) problems.push(`The send function answered ${res.status}.`);
  } catch {
    problems.push('The send function did not answer.');
  }
  try {
    const res = await ask('/rest/v1/rpc/public_health', {
      method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: '{}',
    });
    if (res.status !== 200) problems.push(`The database answered ${res.status}.`);
    else if ((await res.json()).timer !== true) problems.push('The timer has not run in the last hour.');
  } catch {
    problems.push('The database did not answer.');
  }
  return problems;
}

async function main() {
  const { SITE_URL, GITHUB_REPOSITORY, GITHUB_TOKEN, FORCE, FAIL } = process.env;
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
    .split('\n')
    .filter((p) => p && !p.split('/').some((part) => part.startsWith('.')))
    .map((path) => ({ path, size: statSync(path).size }));
  const redeploy = async () => {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/pages/builds`, {
      method: 'POST',
      headers: { authorization: `Bearer ${GITHUB_TOKEN}`, accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`Redeploy request failed: ${res.status} ${await res.text()}`);
  };
  await runCheck({ files, base: SITE_URL, redeploy, force: FORCE === 'true' });
  // After the file check, so a broken server never stops a redeploy.
  const problems = await checkHealth({ ...readConfig(readFileSync('js/config.js', 'utf8')), fail: FAIL === 'true' });
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exitCode = 1;
  else console.log('The server and timer are answering.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
