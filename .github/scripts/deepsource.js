const { setTimeout: sleep } = require('node:timers/promises');
const query = `query($commit: String!) {
  run(commitOid: $commit) { commitOid status repository { vcsUrl } summary { occurrencesIntroduced } }
}`;

async function waitForAnalysis({ token, commit, fetcher = fetch, delay = sleep, now = Date.now, timeoutMs = 1500000, log = message => process.stdout.write(message) }) {
  if (!token || !/^[0-9a-f]{40}$/.test(commit || '')) throw new Error('DeepSource token or commit is unavailable or invalid.');
  const deadline = now() + timeoutMs;
  let lastState = 'analysis not yet available';
  log(`Waiting for DeepSource analysis of commit: ${commit}\n`);
  while (now() < deadline) {
    let result;
    try {
      const response = await fetcher('https://api.deepsource.com/graphql/', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'DeskFlow-CI' },
        body: JSON.stringify({ query, variables: { commit } }) });
      if (!response.ok) {
        if (![429, 500, 502, 503, 504].includes(response.status)) throw new Error(`DeepSource API request failed with HTTP status ${response.status}`);
        lastState = `transient HTTP ${response.status}`;
      } else result = await response.json();
    } catch (error) {
      if (error.message.startsWith('DeepSource API request failed')) throw error;
      lastState = `temporary network or response error: ${error.name}`;
    }
    if (result?.errors) {
      const messages = result.errors.map(error => String(error.message || '')).join(' ').toLowerCase();
      if (['unauthenticated', 'unauthorized', 'forbidden', 'permission denied', 'invalid token'].some(term => messages.includes(term))) throw new Error('DeepSource API reported an authentication or permission error.');
      lastState = 'analysis unavailable or GraphQL error';
    } else if (result?.data?.run) {
      const run = result.data.run;
      const repository = String(run.repository?.vcsUrl || '').replace(/\/$/, '').replace(/\.git$/i, '').toLowerCase();
      if (run.commitOid !== commit || repository !== 'https://github.com/sahanag14/devops_oee') throw new Error('DeepSource analysis does not match the expected repository and commit.');
      if (run.status === 'SUCCESS') {
        log(`DeepSource analysis status: SUCCESS\nIssues introduced: ${run.summary?.occurrencesIntroduced ?? 'unavailable'}\n`);
        return;
      }
      if (!['PENDING', 'READY'].includes(run.status)) throw new Error(`DeepSource analysis failed or ended without success: ${run.status}`);
      lastState = `analysis status ${run.status}`;
    }
    log(`Waiting for matching DeepSource analysis: ${lastState}\n`);
    await delay(Math.min(20000, Math.max(0, deadline - now())));
  }
  throw new Error(`Timed out waiting for DeepSource analysis of commit ${commit}; last state: ${lastState}`);
}

if (require.main === module) waitForAnalysis({ token: process.env.DEEPSOURCE_TOKEN, commit: process.env.CI_COMMIT_SHA }).catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
module.exports = { waitForAnalysis };
