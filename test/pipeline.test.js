const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { waitForAnalysis } = require('../.github/scripts/deepsource');
const { deploy } = require('../.github/scripts/render_deploy');

test('DeepSource accepts only successful analysis for the exact repository and commit', async () => {
  const commit = 'a'.repeat(40);
  const run = { commitOid: commit, status: 'SUCCESS', repository: { vcsUrl: 'https://github.com/SahanaG14/devops_oee' }, summary: { occurrencesIntroduced: 0 } };
  const fake = value => () => ({ ok: true, json: () => ({ data: { run: value } }) });
  const options = { token: crypto.randomBytes(16).toString('hex'), commit, delay: () => Promise.resolve(), log: message => Boolean(message) };
  await waitForAnalysis({ ...options, fetcher: fake(run) });
  await assert.rejects(waitForAnalysis({ ...options, fetcher: fake({ ...run, commitOid: 'b'.repeat(40) }) }), /does not match/);
  await assert.rejects(waitForAnalysis({ ...options, fetcher: fake({ ...run, status: 'FAILURE' }) }), /analysis failed/);
  let elapsed = 0;
  await assert.rejects(waitForAnalysis({ ...options, fetcher: fake(null), now: () => elapsed, timeoutMs: 10, delay: ms => { elapsed += ms; return Promise.resolve(); } }), /Timed out/);
});

test('Render submits one hook and waits for the matching live deployment', async () => {
  const commit = 'a'.repeat(40); const calls = [];
  const fetcher = (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET' });
    if (String(url).endsWith('/srv-dcbcj8flk1mc73d3hfdg')) return { ok: true, json: () => ({ id: 'srv-dcbcj8flk1mc73d3hfdg' }) };
    if (String(url).includes('/deploys?')) {
      const afterHook = calls.some(call => call.method === 'POST');
      return { ok: true, json: () => afterHook ? [{ deploy: { id: 'test-deploy', trigger: 'deploy_hook', commit: { id: commit }, status: 'live' } }] : [] };
    }
    if (options.method === 'POST') return { status: 200, text: () => 'accepted' };
    return { status: 200 };
  };
  await deploy({ key: crypto.randomBytes(20).toString('hex'), hook: 'https://api.render.com/deploy/srv-dcbcj8flk1mc73d3hfdg?key=example', commit, fetcher, delay: () => Promise.resolve(), log: message => Boolean(message) });
  assert.equal(calls.filter(call => call.method === 'POST').length, 1);
  assert.match(calls.find(call => call.method === 'POST').url, /ref=a{40}/);
  assert.ok(calls.some(call => call.url === 'https://devops-oee.onrender.com/'));
});

test('Render verify-only performs no deployment', async () => {
  const calls = [];
  const fetcher = url => { calls.push(String(url)); return { ok: true, json: () => String(url).includes('/deploys?') ? [] : { id: 'srv-dcbcj8flk1mc73d3hfdg' } }; };
  await deploy({ key: crypto.randomBytes(20).toString('hex'), verifyOnly: true, fetcher, log: message => Boolean(message) });
  assert.equal(calls.length, 2);
});

test('Render rejects an unexpected hook before sending a request', async () => {
  const calls = [];
  const fetcher = url => { calls.push(String(url)); return { ok: true, json: () => String(url).includes('/deploys?') ? [] : { id: 'srv-dcbcj8flk1mc73d3hfdg' } }; };
  await assert.rejects(deploy({ key: crypto.randomBytes(20).toString('hex'), hook: 'https://example.com/untrusted', commit: 'a'.repeat(40), fetcher, log: message => Boolean(message) }), /Invalid deployment input/);
  assert.equal(calls.length, 2);
});
