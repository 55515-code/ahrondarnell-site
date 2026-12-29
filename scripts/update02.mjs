   /* touch: 2026-12-29 — triggers a Cloudflare rebuild after the bot commit */
#!/usr/bin/env node
/* =========================================================
   update02 — Connect YouTube (read): Google sign-in, playlist picker
   Patches public/inner-eye/index.html in place.

   Idempotent: every edit checks for its own output first and reports
   "already applied". Anchor-checked: if any anchor is missing, nothing
   is written and the script exits 1.

   Inserted code uses no backticks and no ${} so the patch literals below
   stay plain template strings.
   ========================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'public', 'inner-eye', 'index.html');

const original = fs.readFileSync(FILE, 'utf8');
let src = original;

const report = [];
let missed = 0;

/* ---------- the connect block, inserted as one piece ---------- */
const CONNECT_BLOCK = `/* =========================================================
   CONNECT YOUTUBE (read) — Google sign-in, playlist picker
   ========================================================= */
const READ_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
let readToken = null;            /* memory only, never stored, never exported */
let readBusy = false;

function connMsg(html){ const el = $('#connMsg'); if(el) el.innerHTML = html || ''; }
function connHeading(text){ const el = $('#connHeading'); if(el) el.textContent = text; }
function connSetBusy(on){
  readBusy = on;
  const b = $('#btnConnectGoogle');
  if(!b) return;
  b.disabled = on;
  b.textContent = on ? 'waiting on google' : 'connect youtube';
}
function connDidNotFinish(){
  connSetBusy(false);
  connMsg('<div class="warn">sign in did not finish. tap connect youtube to try again, or paste songs instead.</div>');
}
function readApiError(data, res){
  const e = new Error((data && data.error && data.error.message) || ('HTTP ' + res.status));
  e.status = res.status;
  e.reason = (data && data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason) || '';
  return e;
}
function connError(e){
  if(e && e.reason === 'quotaExceeded'){
    connMsg('<div class="warn">youtube said no more today. the shared limit resets tomorrow. your bound deck still draws and plays. paste songs if you need a new deck now.</div>');
  } else if(e && e.status === 401){
    readToken = null;
    connMsg('<div class="warn">your google sign in ran out. tap connect youtube to sign in again. your deck and journal are untouched.</div>');
  } else {
    connMsg('<div class="err">' + esc((e && e.message) || 'The request failed.') + '</div>');
  }
}

async function readApi(path){
  const res = await fetch('https://www.googleapis.com/youtube/v3/' + path, {
    headers: { 'Authorization': 'Bearer ' + readToken }
  });
  const data = await res.json().catch(() => ({}));
  if(!res.ok) throw readApiError(data, res);
  return data;
}

async function startReadSignIn(){
  if(readBusy) return;
  const cid = ($('#connClientId').value || state.clientIdRead || '').trim();
  if(!cid){ connMsg('<div class="err">Paste a Google OAuth client ID first.</div>'); return; }
  state.clientIdRead = cid;
  store.set(K.clientRead, cid);
  connMsg('');
  connSetBusy(true);
  try{ await loadGis(); }
  catch(e){
    connSetBusy(false);
    connMsg('<div class="err">' + esc((e && e.message) || 'Could not load Google sign-in.') + '</div>');
    return;
  }
  let tc;
  try{
    tc = google.accounts.oauth2.initTokenClient({
      client_id: cid,
      scope: READ_SCOPE,
      callback: (r) => {
        if(r && r.access_token){
          readToken = r.access_token;
          connSetBusy(false);
          loadPlaylists();
        } else {
          connSetBusy(false);
          connMsg('<div class="err">google refused the sign in. this can happen if you closed the window, or if the app has hit its user limit. paste songs instead, or try again later.</div>');
        }
      }
    });
  }catch(e){
    connSetBusy(false);
    connMsg('<div class="err">' + esc((e && e.message) || 'Google sign-in could not start.') + '</div>');
    return;
  }
  try{ tc.requestAccessToken({ prompt: '' }); }
  catch(e){ connDidNotFinish(); }
}

async function loadPlaylists(){
  connMsg('');
  try{
    const out = [];
    let token = '';
    let guard = 0;
    do{
      const d = await readApi('playlists?part=snippet,contentDetails&mine=true&maxResults=50' +
        (token ? '&pageToken=' + encodeURIComponent(token) : ''));
      for(const it of (d.items || [])){
        out.push({
          id: it.id,
          title: (it.snippet && it.snippet.title) || it.id,
          count: (it.contentDetails && it.contentDetails.itemCount) || 0
        });
      }
      token = d.nextPageToken || '';
      guard++;
    } while(token && guard < 4 && out.length < 200);
    renderPlaylists(out);
  }catch(e){ connError(e); }
}

function renderPlaylists(list){
  const box = $('#connList');
  if(!box) return;
  if(!list.length){
    box.innerHTML = '<p class="hint">No playlists came back from this account.</p>' +
      '<div class="row" style="margin-top:10px"><button class="btn sm" id="btnForgetSignIn">forget this sign in</button></div>';
    wireForget();
    return;
  }
  connHeading('pick a playlist');
  box.innerHTML =
    '<p class="hint" style="margin-top:0">tap a playlist to bind it as the deck.</p>' +
    list.map(p =>
      '<div class="mixrow">' +
        '<button class="btn sm" data-pl="' + esc(p.id) + '" data-n="' + p.count + '">' + esc(p.title) + '</button>' +
        '<span class="vid">' + p.count + '</span>' +
      '</div>').join('') +
    '<div class="row" style="margin-top:12px"><button class="btn sm" id="btnForgetSignIn">forget this sign in</button></div>';
  $$('#connList [data-pl]').forEach(b => {
    b.addEventListener('click', () => bindFromPlaylist(b.dataset.pl, Number(b.dataset.n)));
  });
  wireForget();
}

function wireForget(){
  const f = $('#btnForgetSignIn');
  if(f) f.addEventListener('click', forgetSignIn);
}

function forgetSignIn(){
  readToken = null;
  connSetBusy(false);
  connHeading('your playlists');
  const box = $('#connList'); if(box) box.innerHTML = '';
  connMsg('<div class="ok">forgotten. your deck and journal are untouched.</div>');
}

async function fetchPlaylistRead(id){
  const out = [];
  let token = '';
  let guard = 0;
  do{
    const url = 'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50' +
      '&playlistId=' + encodeURIComponent(id) +
      (token ? '&pageToken=' + encodeURIComponent(token) : '');
    const res = await fetch(url, { headers: { 'Authorization': 'Bearer ' + readToken } });
    const data = await res.json().catch(() => ({}));
    if(!res.ok) throw readApiError(data, res);
    for(const it of (data.items || [])){
      const s = it.snippet;
      if(!s) continue;
      if(s.title === 'Deleted video' || s.title === 'Private video') continue;
      let artist = (s.videoOwnerChannelTitle || '').replace(/ - Topic$/, '');
      let title = s.title || '';
      if(!artist && title.indexOf(' - ') > -1){
        const parts = title.split(' - ');
        artist = parts[0];
        title = parts.slice(1).join(' - ');
      }
      out.push({ artist: artist, title: title, videoId: (s.resourceId && s.resourceId.videoId) || '' });
    }
    token = data.nextPageToken || '';
    guard++;
  } while(token && guard < 40);
  return out;
}

async function bindFromPlaylist(id, count){
  if(!count){
    connMsg('<div class="warn">that playlist has no songs in it. pick another, or add songs to it in youtube and come back.</div>');
    return;
  }
  connMsg('<div class="ok">binding…</div>');
  try{
    const tracks = await fetchPlaylistRead(id);
    if(!tracks.length) throw new Error('No songs came back from that playlist.');
    connMsg('');
    connHeading('your playlists');
    const box = $('#connList'); if(box) box.innerHTML = '';
    connSetBusy(false);
    bindDeck(tracks, 'api', id);
  }catch(e){ connError(e); }
}

$('#btnConnectGoogle').addEventListener('click', startReadSignIn);

/* a person who switches apps mid sign-in must never be left on a dead button */
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState !== 'visible') return;
  if(readBusy && !readToken) connDidNotFinish();
});

`;

/* ---------- the edits ---------- */
const EDITS = [
  {
    id: '1 connect tab first in the row',
    marker: '<button data-imp="connect">Connect</button>',
    find: `      <div class="imp-tabs" id="impTabs">
        <button class="on" data-imp="paste">Paste songs</button>`,
    replace: `      <div class="imp-tabs" id="impTabs">
        <button data-imp="connect">Connect</button>
        <button class="on" data-imp="paste">Paste songs</button>`
  },
  {
    id: '2 connect pane markup',
    marker: 'id="imp-connect"',
    find: `      <div class="imp-pane on" id="imp-paste">`,
    replace: `      <div class="imp-pane" id="imp-connect">
        <p class="label" id="connHeading" style="font-size:10.5px;color:var(--gold)">your playlists</p>
        <p class="hint" style="margin-top:0">sign in with google. pick a playlist. it becomes the deck. nothing leaves this phone except the request to google.</p>
        <p class="hint" id="connLimit">this runs on one shared google project. it works for about a hundred people, then it stops. after that, bring your own client ID in the youtube key tab.</p>
        <div class="row">
          <button class="btn sm" id="btnConnectGoogle">connect youtube</button>
        </div>
        <p class="hint" id="connWarnLine">no key to paste. google will warn you this app is not verified. read it, then decide.</p>
        <p class="label" style="margin-top:18px">Google OAuth client ID</p>
        <input type="text" id="connClientId" placeholder="xxxxx.apps.googleusercontent.com">
        <p class="hint">reading playlists asks google for youtube.readonly. writing mixes back in the Mix tab asks for the write scope and has its own box there.</p>
        <div id="connMsg"></div>
        <div id="connList"></div>
      </div>

      <div class="imp-pane on" id="imp-paste">`
  },
  {
    id: '3 welcome overlay: connect first, file demoted',
    marker: 'data-go="connect"',
    find: `      <button class="btn primary" data-go="paste">Paste song names <small>fastest</small></button>
      <button class="btn" data-go="file">Import a file <small>csv · txt · json</small></button>
      <button class="btn" data-go="api">YouTube playlist + key <small>full list</small></button>`,
    replace: `      <button class="btn primary" data-go="connect">connect youtube <small>your playlists, one tap. google will show a warning first.</small></button>
      <button class="btn" data-go="paste">paste songs <small>no account, no key, no warning</small></button>
      <button class="btn" data-go="api">YouTube playlist + key <small>bring your own client ID</small></button>`
  },
  {
    id: '4 state: read client ID field',
    marker: "clientIdRead:''",
    find: `  clientId:'', token:null,`,
    replace: `  clientId:'', clientIdRead:'', token:null,`
  },
  {
    id: '5 storage keys: two separate client ID keys',
    marker: "clientRead:'iye.oauthRead.v1'",
    find: `  mix:'iye.mix.v5', mixName:'iye.mixname.v5', client:'iye.client.v5'`,
    replace: `  mix:'iye.mix.v5', mixName:'iye.mixname.v5', client:'iye.client.v5',
  clientRead:'iye.oauthRead.v1', clientWrite:'iye.oauthWrite.v1'`
  },
  {
    id: '6 load: migrate old shared client ID to the write-only key',
    marker: 'state.clientIdRead = store.get(K.clientRead',
    find: `  state.clientId = store.get(K.client, '') || '';`,
    replace: `  /* client ID split: the old shared value becomes write-only; reading gets its own key */
  const legacyCid = store.get(K.client, '') || '';
  if(legacyCid && !store.get(K.clientWrite, '')) store.set(K.clientWrite, legacyCid);
  if(legacyCid) store.del(K.client);
  state.clientId = store.get(K.clientWrite, '') || '';
  state.clientIdRead = store.get(K.clientRead, '') || '';`
  },
  {
    id: '7 write path uses the write key only',
    marker: 'store.set(K.clientWrite, cid);',
    find: `  state.clientId = cid;
  store.set(K.client, cid);`,
    replace: `  state.clientId = cid;
  store.set(K.clientWrite, cid);`
  },
  {
    id: '8 mix tab label states the scope',
    marker: 'write access (asks google for the youtube scope)',
    find: `      <p class="label" style="margin-top:18px">OAuth client ID</p>`,
    replace: `      <p class="label" style="margin-top:18px">OAuth client ID — write access (asks google for the youtube scope)</p>`
  },
  {
    id: '9 config export carries the read client ID (never a token)',
    marker: 'clientIdRead: state.clientIdRead,',
    find: `      clientId: state.clientId,
      key: includeKey ? state.key : ''`,
    replace: `      clientId: state.clientId,
      clientIdRead: state.clientIdRead,
      key: includeKey ? state.key : ''`
  },
  {
    id: '10 config import restores the read client ID',
    marker: 'if(c.clientIdRead) state.clientIdRead = c.clientIdRead;',
    find: `      if(c.clientId) state.clientId = c.clientId;`,
    replace: `      if(c.clientId) state.clientId = c.clientId;
      if(c.clientIdRead) state.clientIdRead = c.clientIdRead;`
  },
  {
    id: '11 config import stores both client ID keys',
    marker: 'store.set(K.clientRead, state.clientIdRead);',
    find: `      if(state.clientId) store.set(K.client, state.clientId);`,
    replace: `      if(state.clientId) store.set(K.clientWrite, state.clientId);
      if(state.clientIdRead) store.set(K.clientRead, state.clientIdRead);`
  },
  {
    id: '12 wipe clears both client ID keys',
    marker: 'K.clientRead, K.clientWrite].forEach',
    find: `  [K.tracks, K.source, K.key, K.journal, K.spread, K.playlist, K.mix, K.mixName, K.client].forEach(k => store.del(k));`,
    replace: `  [K.tracks, K.source, K.key, K.journal, K.spread, K.playlist, K.mix, K.mixName, K.client, K.clientRead, K.clientWrite].forEach(k => store.del(k));`
  },
  {
    id: '13 wipe drops the in-memory read token',
    marker: "state.clientId = ''; state.clientIdRead = '';",
    find: `  state.playlistId = ''; state.mix = []; state.mixName = 'Untitled mix'; state.clientId = '';`,
    replace: `  state.playlistId = ''; state.mix = []; state.mixName = 'Untitled mix'; state.clientId = ''; state.clientIdRead = '';
  readToken = null;`
  },
  {
    id: '14 boot fills the read client ID box',
    marker: "$('#connClientId').value = state.clientIdRead;",
    find: `if(state.clientId) $('#mixClientId').value = state.clientId;`,
    replace: `if(state.clientId) $('#mixClientId').value = state.clientId;
if(state.clientIdRead) $('#connClientId').value = state.clientIdRead;`
  },
  {
    id: '15 connect logic block',
    marker: 'CONNECT YOUTUBE (read) — Google sign-in, playlist picker',
    find: `/* =========================================================
   YOUTUBE WRITE (OAuth) — optional
   ========================================================= */`,
    replace: CONNECT_BLOCK + `/* =========================================================
   YOUTUBE WRITE (OAuth) — optional
   ========================================================= */`
  },
  {
    id: '16 "Connect your playlist" opens the connect tab',
    marker: "goView('deck'); openImpTab('connect');",
    find: `$('#btnConnect').addEventListener('click', () => goView('deck'));`,
    replace: `$('#btnConnect').addEventListener('click', () => { goView('deck'); openImpTab('connect'); });`
  }
];

/* ---------- run ---------- */
for(const e of EDITS){
  if(src.includes(e.marker)){
    report.push(e.id + ' already applied');
    continue;
  }
  if(!src.includes(e.find)){
    report.push('MISSED anchor: ' + e.id);
    missed++;
    continue;
  }
  src = src.replace(e.find, e.replace);
  report.push(e.id + ' applied');
}

for(const line of report) console.log('update02: ' + line);

if(missed){
  console.log('update02: ' + missed + ' anchor(s) missed — nothing written');
  process.exit(1);
}

if(src === original){
  console.log('update02: no changes to write');
} else {
  fs.writeFileSync(FILE, src, 'utf8');
  console.log('update02: wrote ' + path.relative(ROOT, FILE));
}
