// The desktop app's "Set up a new server" page (docs/deploy.md, "Without SSH"), a data: page like the start page
// (connect.cjs offlinePage) that main.cjs updates through window.tdSetup(model) without a reload. Its buttons navigate to
// taskdesk-setup://<action>, which main.cjs catches: new (make a token), watch?t=<token> (a pasted one), copy?what=
// cloud|bash|watch|code|agent, join, cancel. Everything it shows comes as plain JSON (setupclaim.cjs viewOf); no HTML from
// the server is ever put into the page.

const ACTION = 'taskdesk-setup://';
// Texts in the person's language (i18n.cjs). The server's own words (setupclaim.cjs viewOf, shared with the website) stay.
const { t: L, esc, getLang } = require('./i18n.cjs');
const { agentPrompt } = require('./setupprompt.cjs');

/**
 * The model as the page gets it: `help` says whether "Copy for my agent" has something to copy (a failed step's log,
 * the closed ports or an error, as in the tour; #1333). main.cjs copies the prompt itself (copy?what=agent): a data:
 * page has no clipboard.
 */
function pageModel(model) {
  return model && model.mode === 'watch' ? { ...model, help: !!agentPrompt(model.view) } : model;
}

function setupPage(model) {
  const json = JSON.stringify(pageModel(model)).replace(/</g, '\\u003c');
  const h = (key) => esc(L(key));
  // The script's own words, in the person's language.
  const words = JSON.stringify({
    server: L('Server {where}'), reachable: L('reachable'), unreachable: L('not reachable'), checking: L('checking'),
    open: L('Open {ports} in the firewall in front of the server ({name}):'), join: L('Join {host}'), joinNow: L('Join now'),
    joining: L('Joining…'), until: L('valid until {time}'), help: L('Copy for my agent'), copied: L('Copied'),
  }).replace(/</g, '\\u003c');
  const html = `<!doctype html><html lang="${getLang()}"><head><meta charset="utf-8"><title>${h('Taskdesk · Set up a new server')}</title><style>
  :root { --bg:#fafaf8; --ink:#2b2724; --muted:#857d76; --line:#e7e3de; --soft:#f1eeea; --accent:#d97757; --ok:#5b9a6b; --bad:#c2554a; --btn:#2b2724; --btnink:#fafaf8; }
  @media (prefers-color-scheme: dark) { :root { --bg:#1d1b1a; --ink:#ece8e3; --muted:#9a928b; --line:#36322f; --soft:#262321; --btn:#ece8e3; --btnink:#1d1b1a; } }
  * { box-sizing:border-box } [hidden] { display:none !important }
  html,body { margin:0; min-height:100% }
  body { font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Helvetica Neue",sans-serif; background:var(--bg); color:var(--ink); }
  .drag { position:fixed; inset:0 0 auto 0; height:28px; -webkit-app-region:drag }
  main { width:min(560px,90vw); margin:48px auto 40px }
  h1 { font-size:18px; font-weight:600; margin:0 0 6px } p { margin:0 0 10px; color:var(--muted) }
  button { font:inherit; font-weight:550; padding:7px 16px; border-radius:8px; border:0; background:var(--btn); color:var(--btnink); cursor:pointer }
  button.alt { background:transparent; color:var(--ink); border:1px solid var(--line) }
  button:hover { opacity:.88 } button kbd { font:11px ui-monospace,Menlo,monospace; opacity:.6; margin-left:8px }
  .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:14px 0 }
  input { flex:1; min-width:0; font:13px ui-monospace,Menlo,Consolas,monospace; padding:7px 10px; border-radius:8px; border:1px solid var(--line); background:transparent; color:var(--ink) }
  ol { list-style:none; padding:0; margin:18px 0; border:1px solid var(--line); border-radius:10px }
  li { display:flex; gap:10px; padding:8px 12px; border-top:1px solid var(--line) } li:first-child { border-top:0 }
  li i { flex:none; width:16px; height:16px; margin-top:2px; border-radius:50%; border:1.5px solid var(--line) }
  li.done i { background:var(--ok); border-color:var(--ok) } li.failed i { background:var(--bad); border-color:var(--bad) }
  li.running i { border-color:var(--accent); border-right-color:transparent; animation:spin .8s linear infinite }
  @keyframes spin { to { transform:rotate(360deg) } }
  li small { display:block; color:var(--muted); font-size:12px }
  li.pending { color:var(--muted) }
  .box { border:1px solid var(--line); border-radius:10px; padding:12px 14px; margin:14px 0; background:var(--soft) }
  .box h2 { font-size:13.5px; margin:0 0 6px }
  .box.bad { border-color:var(--bad) }
  .chk { display:flex; gap:16px; font-size:12.5px; color:var(--muted) }
  .chk span::before { content:''; display:inline-block; width:7px; height:7px; margin-right:6px; border-radius:50%; background:var(--line) }
  .chk .ok::before { background:var(--ok) } .chk .fail::before { background:var(--bad) }
  .chk .checking::before { background:var(--accent) }
  textarea, pre, .code { width:100%; font:12px/1.45 ui-monospace,Menlo,Consolas,monospace; color:var(--ink); background:var(--bg); border:1px solid var(--line); border-radius:8px; padding:8px 10px; user-select:text; white-space:pre-wrap; word-break:break-all; margin:6px 0 }
  textarea { height:150px; resize:vertical }
  pre { max-height:220px; overflow:auto }
  details { margin:14px 0 } summary { cursor:pointer; font-weight:550 }
  .tabs { display:flex; gap:6px; margin-top:8px } .tabs button { padding:4px 10px; font-size:12.5px }
  .tabs button[aria-pressed=false] { background:transparent; color:var(--ink); border:1px solid var(--line) }
  .fine { font-size:12px; color:var(--muted) }
  .err { color:var(--bad); font-size:12.5px }
</style></head><body>
<div class="drag"></div>
<main role="main" aria-live="polite">
  <section id="start" hidden>
    <h1>${h('Set up a new server')}</h1>
    <p>${h('Taskdesk installs itself on a new Ubuntu 24.04 machine with any cloud provider (4 vCPU and 8 GB recommended). This page shows the install and joins your computer when it is done. No SSH needed.')}</p>
    <div class="row"><button id="create" type="button" title="${h('Create the machine at Hetzner, DigitalOcean, Vultr or Akamai, or set up a Hostinger VPS, with an API token (C)')}">${h('Create my server')}<kbd>C</kbd></button><span class="fine">${h('with an API token of your cloud provider')}</span></div>
    <div class="row"><button id="new" type="button" class="alt" title="${h('Make a setup token and paste the user data into your provider yourself (N)')}">${h('Make a setup token')}<kbd>N</kbd></button><span class="fine">${h('any provider: you paste a few lines into the machine’s user data')}</span></div>
    <p>${h('Made one already, on the website or another computer? Paste it:')}</p>
    <form class="row" id="pf"><input id="tok" placeholder="${h('tdc1_… or https://taskdesk.dev/setup/#tdc1_…')}" spellcheck="false" aria-label="${h('Setup token')}"><button type="submit" class="alt">${h('Watch')}</button></form>
    <p class="err" id="serr" hidden></p>
    <div class="row"><button id="back" type="button" class="alt">${h('Cancel')}<kbd>Esc</kbd></button></div>
  </section>
  <section id="watch" hidden>
    <h1 id="t"></h1><p id="b"></p>
    <p class="fine" id="made" hidden></p>
    <p class="err" id="werr" hidden></p>
    <div class="box" id="joinbox" hidden>
      <h2>${h('Your join code')}</h2>
      <div class="code" id="code"></div>
      <div class="row"><button id="join" type="button">${h('Join now')}<kbd>↵</kbd></button><button id="copycode" type="button" class="alt">${h('Copy')}</button><span class="fine" id="until"></span></div>
      <p class="fine">${h('It works once, for one computer. For your phone: after the join, open Settings › Taskdesk network › Add a phone and scan that code.')}</p>
    </div>
    <ol id="steps"></ol>
    <p class="fine" id="srv"></p>
    <div class="box" id="fw" hidden>
      <h2>${h('Reachable from the internet')}</h2>
      <div class="chk"><span id="tcp">${h('443/tcp (network and certificate)')}</span><span id="udp">${h('3478/udp (direct connections)')}</span></div>
      <div id="fix" hidden><p style="margin-top:10px" id="fixhead"></p><p id="fixtext" style="color:var(--ink)"></p></div>
    </div>
    <details id="logbox" hidden><summary>${h('What the server logged')}</summary><pre id="log"></pre></details>
    <div class="row" id="helprow" hidden><button type="button" id="help" title="${h('Copy the problem as a prompt for Claude Code or Codex (A)')}">${h('Copy for my agent')}<kbd>A</kbd></button></div>
    <details id="ud">
      <summary>${h('User data for your new server')}</summary>
      <p class="fine" style="margin-top:8px">${h('Paste it into the user data (or “initialization script”, “cloud-init”) field when you create the machine. Most providers take the cloud-config; use the script where only a shell script fits.')}</p>
      <div class="tabs"><button type="button" id="tcloud" aria-pressed="true">cloud-config</button><button type="button" id="tbash" aria-pressed="false">${h('Script')}</button></div>
      <textarea id="udt" readonly spellcheck="false"></textarea>
      <div class="row"><button type="button" id="copyud" class="alt">${h('Copy user data')}</button></div>
    </details>
    <details id="other"><summary>${h('Watch on another device')}</summary><p class="fine" style="margin-top:8px">${h('The setup page on the website shows the same. The token is in the part after #, which no server ever sees.')}</p><div class="row"><button type="button" id="copyw" class="alt">${h('Copy the link')}</button></div></details>
    <div class="row"><button id="stop" type="button" class="alt">${h('Stop watching')}<kbd>Esc</kbd></button></div>
  </section>
</main>
<script>
  let m = ${json}, tab = 'cloud', copied = 0;
  const W = ${words};
  const $ = (id) => document.getElementById(id);
  const go = (a) => { location.href = ${JSON.stringify(ACTION)} + a; };
  function render() {
    $('start').hidden = m.mode !== 'start';
    $('watch').hidden = m.mode !== 'watch';
    $('serr').hidden = !m.error; $('serr').textContent = m.error || '';
    if (m.mode !== 'watch') return;
    const v = m.view || {};
    $('t').textContent = v.title || ''; $('b').textContent = v.body || ''; $('b').hidden = !v.body;
    $('werr').hidden = !v.error; $('werr').textContent = v.error || '';
    $('steps').innerHTML = '';
    $('steps').hidden = !(v.steps || []).length;
    for (const s of v.steps || []) {
      const li = document.createElement('li'); li.className = s.status;
      li.append(document.createElement('i'));
      const d = document.createElement('div'); d.textContent = s.label;
      if (s.text && s.status !== 'pending') { const sm = document.createElement('small'); sm.textContent = s.text; d.append(sm); }
      li.append(d); $('steps').append(li);
    }
    const sv = v.server || {};
    $('srv').textContent = sv.ip || sv.meshHost ? W.server.replace('{where}', [sv.ip, sv.meshHost].filter(Boolean).join(' · ') + (sv.provider && sv.provider !== 'other' ? ' · ' + sv.providerName : '')) : '';
    const c = v.checks || {};
    $('fw').hidden = !(c.due || c.tcp || c.udp) || ['joined', 'gone', 'tampered', 'expired', 'noreport'].includes(v.phase);
    for (const k of ['tcp', 'udp']) { $(k).className = c[k] || ''; $(k).title = c[k] === 'ok' ? W.reachable : c[k] === 'fail' ? W.unreachable : W.checking; }
    $('fix').hidden = !v.fix;
    $('fw').className = 'box' + (v.fix ? ' bad' : '');
    if (v.fix) { $('fixhead').textContent = W.open.replace('{ports}', v.fix.ports).replace('{name}', v.fix.name); $('fixtext').textContent = v.fix.text; }
    $('logbox').hidden = !(v.log && v.log.length); $('log').textContent = (v.log || []).join('\\n');
    $('helprow').hidden = !m.help; $('help').firstChild.textContent = copied ? W.copied : W.help;
    $('joinbox').hidden = !v.join;
    if (v.join) {
      $('code').textContent = v.join.code;
      $('join').firstChild.textContent = v.join.host ? W.join.replace('{host}', v.join.host) : W.joinNow; // the server it joins, by its address
      $('join').hidden = m.trusted && m.joining; $('join').disabled = !!m.joining;
      $('until').textContent = m.joining ? W.joining : v.join.until ? W.until.replace('{time}', new Date(v.join.until).toLocaleTimeString(document.documentElement.lang === 'de' ? 'de-DE' : [], { hour: '2-digit', minute: '2-digit' })) : '';
    }
    $('udt').value = tab === 'cloud' ? m.cloud || '' : m.bash || '';
    $('tcloud').setAttribute('aria-pressed', String(tab === 'cloud')); $('tbash').setAttribute('aria-pressed', String(tab === 'bash'));
    $('ud').hidden = !m.cloud || !!m.made;
    $('made').hidden = !m.made;
    if (m.made) $('made').textContent = 'Created at ' + m.made.providerName + (m.made.name ? ' as ' + m.made.name : '') + (m.made.ip ? ' · ' + m.made.ip : '') + (m.made.price ? ' · ' + m.made.price + ' a month' : '') + '. To delete it later: Delete This Server in the app’s menu.';
  }
  window.tdSetup = (next) => { const first = m.mode !== next.mode; m = next; render(); if (first && m.mode === 'watch') $('ud').open = !!m.fresh; };
  $('new').onclick = () => go('new');
  $('create').onclick = () => go('create');
  $('pf').onsubmit = (e) => { e.preventDefault(); const v = $('tok').value.trim(); if (v) go('watch?t=' + encodeURIComponent(v)); };
  $('back').onclick = () => go('cancel');
  $('stop').onclick = () => go('cancel');
  $('join').onclick = () => go('join');
  $('copycode').onclick = () => go('copy?what=code');
  $('copyud').onclick = () => go('copy?what=' + tab);
  $('copyw').onclick = () => go('copy?what=watch');
  const copyHelp = () => {
    if (!m.help) return;
    go('copy?what=agent');
    clearTimeout(copied);
    copied = setTimeout(() => { copied = 0; render(); }, 2000);
    render();
  };
  $('help').onclick = copyHelp;
  $('tcloud').onclick = () => { tab = 'cloud'; render(); };
  $('tbash').onclick = () => { tab = 'bash'; render(); };
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return go('cancel');
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (m.mode === 'start' && e.key === 'n') go('new');
    if (m.mode === 'start' && e.key === 'c') go('create');
    if (m.mode === 'watch' && e.key === 'Enter' && m.view && m.view.join && !m.joining) go('join');
    if (m.mode === 'watch' && e.key === 'a' && !e.metaKey && !e.ctrlKey && !e.altKey) copyHelp();
  });
  render();
  if (m.mode === 'watch') $('ud').open = !!m.fresh;
  if (m.mode === 'start') $('create').focus();
</script></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

/** An action the page navigated to: {action, params}, or null when the address is not one. */
function parseAction(url) {
  if (!String(url).startsWith(ACTION)) return null;
  const rest = String(url).slice(ACTION.length);
  const [action, query = ''] = rest.split('?');
  return { action: action.replace(/\/+$/, ''), params: new URLSearchParams(query) };
}

module.exports = { ACTION, setupPage, parseAction, pageModel };
