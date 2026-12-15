const { setTimeout: sleep } = require('node:timers/promises');
const SERVICE = 'srv-dcbcj8flk1mc73d3hfdg';
const API = `https://api.render.com/v1/services/${SERVICE}`;

async function deploy({ key, hook, commit, verifyOnly = false, fetcher = fetch, delay = sleep, now = Date.now, timeoutMs = 1200000, log = message => process.stdout.write(message) }) {
  if (!key) throw new Error('Render API key is unavailable.');
  async function api(path) {
    let response;
    try { response = await fetcher(`${API}${path}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30000) }); }
    catch (error) { throw new Error(`Render API request failed: ${error.name}`); }
    if (!response.ok) throw new Error(`Render API request failed with HTTP ${response.status}`);
    return response.json();
  }
  async function deployments() {
    const data = await api('/deploys?limit=100');
    if (!Array.isArray(data)) throw new Error('Unexpected Render deploy list response.');
    return data.filter(item => item && typeof item.deploy === 'object').map(item => item.deploy);
  }
  const service = await api('');
  if (service.id !== SERVICE) throw new Error('Render API did not return the expected service.');
  const before = await deployments();
  log('Render API authentication and deployment read access verified.\n');
  if (verifyOnly) return;
  let url;
  try { url = new URL(hook); } catch { throw new Error('Invalid deployment input; no request was sent.'); }
  if (!/^[0-9a-f]{40}$/.test(commit || '') || url.origin !== 'https://api.render.com' || url.pathname !== `/deploy/${SERVICE}` || url.username || url.password || url.hash) throw new Error('Invalid deployment input; no request was sent.');
  const oldIds = new Set(before.map(item => item.id));
  url.searchParams.set('ref', commit);
  let response;
  try { response = await fetcher(url.toString(), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000) }); }
  catch (error) { throw new Error(`Render hook request failed or outcome is unknown; do not retry blindly: ${error.name}`); }
  log(`Render hook HTTP status: ${response.status}\n`);
  if (![200, 202].includes(response.status)) throw new Error('Render did not accept the deploy request.');
  let deployId = null;
  try { const body = await response.text(); if (body) deployId = JSON.parse(body)?.deploy?.id || null; }
  catch { log('Hook response was not JSON; checking Render deployment records.\n'); }
  log('Render accepted the request; waiting for the corresponding deploy to become live.\n');
  const deadline = now() + timeoutMs;
  while (now() < deadline) {
    const all = await deployments();
    const matches = deployId ? all.filter(item => item.id === deployId) : all.filter(item => !oldIds.has(item.id) && item.trigger === 'deploy_hook' && item.commit?.id === commit);
    if (matches.length > 1) throw new Error('Multiple matching deploys found; cannot verify which request completed.');
    if (matches.length) {
      const current = matches[0];
      if (current.commit?.id !== commit) throw new Error('Render deploy commit does not match the workflow commit.');
      log(`Render deployment status: ${current.status}\n`);
      if (current.status === 'live') {
        const page = await fetcher('https://devops-oee.onrender.com/', { redirect: 'error', signal: AbortSignal.timeout(90000) });
        if (page.status !== 200) throw new Error('Live website did not return HTTP 200.');
        log('Verified deployment is live and website returned HTTP 200.\n');
        return;
      }
      if (['build_failed', 'update_failed', 'canceled', 'pre_deploy_failed', 'deactivated'].includes(current.status)) throw new Error(`Render deployment did not become live: ${current.status}`);
    }
    await delay(Math.min(15000, Math.max(0, deadline - now())));
  }
  throw new Error('Render deployment was not verified before the timeout; do not retry blindly.');
}
if (require.main === module) deploy({ key: process.env.RENDER_API_KEY, hook: process.env.RENDER_DEPLOY_HOOK, commit: process.env.CI_COMMIT_SHA, verifyOnly: process.argv.includes('--verify-only') }).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
module.exports = { deploy };
