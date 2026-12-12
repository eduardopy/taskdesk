// "Copy for my agent" in the separate "Set up a new server" window (#1333): the page shows it when there is a problem to
// hand over (pageModel), the button has its key and tooltip, and main.cjs copies the prompt on copy?what=agent. That the
// prompt is the tour's word for word: web/setupprompt.test.ts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { viewOf } = require('./setupclaim.cjs');
const { setupPage, parseAction, pageModel } = require('./setuppage.cjs');
const { agentPrompt } = require('./setupprompt.cjs');

const server = { ip: '192.0.2.10', meshHost: '192-0-2-10.sslip.io', provider: 'hetzner' };
const watch = (view) => ({ mode: 'watch', token: 'tdc1_x', view });
const failed = viewOf({ steps: [{ id: 'install', status: 'failed', text: 'apt-get exited with 100' }], server, log: ['E: Unable to locate package libfoo1'] });

test('the page offers it for a failed step, closed ports or an error, as the tour does', () => {
  assert.equal(pageModel(watch(failed)).help, true);
  assert.equal(pageModel(watch(viewOf({ steps: [], server, log: [] }, { checks: { tcp: 'fail' } }))).help, true);
  assert.equal(pageModel(watch(viewOf(null, { error: 'The setup relay did not answer.' }))).help, true);
});

test('not while all goes well, once the watch is over, or on the start screen', () => {
  assert.equal(pageModel(watch(viewOf({ steps: [{ id: 'code', status: 'running' }], server, log: [] }))).help, false);
  assert.equal(pageModel(watch({ ...viewOf({ joined: true, steps: [], server, log: ['x'] }), error: 'old' })).help, false);
  assert.deepEqual(pageModel({ mode: 'start', error: '' }), { mode: 'start', error: '' });
});

test('the button: its key A in the tooltip, hidden until the model says there is something to copy', () => {
  const html = decodeURIComponent(setupPage(watch(failed)).replace(/^data:text\/html;charset=utf-8,/, ''));
  assert.match(html, /<div class="row" id="helprow" hidden><button type="button" id="help" title="Copy the problem as a prompt for Claude Code or Codex \(A\)">Copy for my agent<kbd>A<\/kbd><\/button><\/div>/);
  assert.match(html, /"help":true/, 'the first render knows it too');
  assert.match(html, /\$\('helprow'\)\.hidden = !m\.help;/);
  assert.match(html, /go\('copy\?what=agent'\)/);
  assert.match(html, /e\.key === 'a' && !e\.metaKey && !e\.ctrlKey && !e\.altKey\) copyHelp\(\)/, '⌘A still selects all');
  assert.deepEqual([...parseAction('taskdesk-setup://copy?what=agent').params], [['what', 'agent']]);
});

test('main.cjs copies the prompt itself and sends the page its model through pageModel', () => {
  const src = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
  assert.match(src, /what === 'agent' \? setupPrompt\.agentPrompt\(m\.view\)/);
  assert.match(src, /window\.tdSetup\(\$\{JSON\.stringify\(setupPageMod\.pageModel\(setupModel\)\)\}\)/);
  assert.ok(agentPrompt(failed).includes('E: Unable to locate package libfoo1'));
});
