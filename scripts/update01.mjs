import fs from 'node:fs';

const FILE = 'public/inner-eye/index.html';
let s = fs.readFileSync(FILE, 'utf8');
const done = [], missed = [];

function sub(name, re, next){
  if(s.includes(next)){ done.push(name + ' already applied'); return; }
  if(!re.test(s)){ missed.push(name); return; }
  s = s.replace(re, () => next);
  done.push(name);
}

// 1 — visible save failure
if(s.includes('function warnStorage(')) done.push('1 already applied');
else {
  s = s.replace(/const store = \{\s*get\(k, fallback\)\{[\s\S]*?\n\};/, () => `let storageWarned = false;
function warnStorage(){
  if(storageWarned) return;
  storageWarned = true;
  const el = document.getElementById('storageWarn');
  if(!el) return;
  el.innerHTML = '<div class="warn">Saving failed on this device. Your last change may not stick. Go to <b>Config → Export config</b> and save your setup, then free up space or leave private mode and reload.</div>';
  if(!el.offsetParent && typeof goView === 'function') goView('table');
}
const store = {
  get(k, fallback){
    try{ const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); }
    catch(e){ return fallback; }
  },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){ warnStorage(); } },
  del(k){ try{ localStorage.removeItem(k); }catch(e){ warnStorage(); } }
};`);
  done.push('1 store block');
}
const legacyMessage = 'Saving failed: this browser refused to store data.';
const legacyAt = s.indexOf(legacyMessage);
if(legacyAt >= 0){
  const legacyStart = s.lastIndexOf('\nfunction ', legacyAt);
  const legacyEnd = s.indexOf('\n}', legacyAt);
  if(legacyStart < 0 || legacyEnd < 0) missed.push('1 legacy storage handler');
  else {
    s = s.slice(0, legacyStart) + s.slice(legacyEnd + 2);
    done.push('1 remove legacy storage handler');
  }
} else done.push('1 legacy storage handler already absent');

// 2 — empty paste
sub('2 empty paste',
  /\$\('#btnBindPaste'\)\.addEventListener\('click', \(\) => \{[\s\S]*?\n\}\);/,
  `$('#btnBindPaste').addEventListener('click', () => {
  const box = $('#pasteBox');
  let msg = $('#pasteMsg');
  if(!msg){ msg = document.createElement('div'); msg.id = 'pasteMsg'; $('#imp-paste').appendChild(msg); }
  const tracks = parseList(box.value);
  if(!tracks.length){
    msg.innerHTML = '<div class="err">Nothing to bind yet. Paste one song per line, <b>Artist - Title</b>, then tap again.</div>';
    return;
  }
  msg.innerHTML = '';
  bindDeck(tracks, 'paste');
  box.value = '';
});`);

// 3 — new mix confirm
sub('3 mix confirm',
  /\$\('#btnMixNew'\)\.addEventListener\('click', \(\) => \{\s*(?:\n\s*)?if\(state\.mix\.length[\s\S]*?\n\s*state\.mix = \[\];/,
  `$('#btnMixNew').addEventListener('click', () => {
  if(state.mix.length && !confirm('Start a new mix? The current mix (' + state.mix.length + ' songs) will be cleared. Export first if you want to keep it.')) return;
  state.mix = [];`);

// 4 — play mix with no links
sub('4 play mix message',
  /\$\('#btnPlayMix'\)\.addEventListener\('click', \(\) => \{[\s\S]*?\n\}\);/,
  `$('#btnPlayMix').addEventListener('click', () => {
  const have = state.mix.filter(t => t.videoId).length;
  const list = $('#mixList');
  let msg = $('#mixPlayMsg');
  if(!msg){ msg = document.createElement('div'); msg.id = 'mixPlayMsg'; list.parentNode.insertBefore(msg, list); }
  if(!have){
    msg.innerHTML = '<div class="warn">No songs in this mix have video links yet, so there is nothing to play. ' +
      'Paste YouTube links, or add a key and use <b>Find missing links</b> on the Deck tab.</div>';
    msg.scrollIntoView({behavior:'smooth', block:'start'});
    return;
  }
  msg.innerHTML = '';
  openPlayer(state.mix, 0);
  goView('table');
});`);

// 5 — small-deck spreads
if(s.includes('function spreadFor(')){
  if(/function spreadFor\(n\)\{[\s\S]*?return SPREADS\[7\];/.test(s)) done.push('5 spreadFor already applied');
  else missed.push('5 spreadFor fallback');
}
else {
  const anchor = s.indexOf('The next turn');
  const close = anchor < 0 ? -1 : s.indexOf('\n};', anchor);
  if(close < 0) missed.push('5 SPREADS close');
  else {
    s = s.slice(0, close + 3) + `
function spreadFor(n){
  for(const k of [1,3,5,7]){ if(k >= n) return SPREADS[k]; }
  return SPREADS[7];
}` + s.slice(close + 3);
    done.push('5 spreadFor');
  }
}
const pairs = [
  ["(SPREADS[drawn.length] || {pos:[]}).pos", "spreadFor(drawn.length).pos.slice(0, drawn.length)"],
  ["(SPREADS[drawn.length] || {name:'Draw'}).name", "spreadFor(drawn.length).name"],
  ["(SPREADS[state.current.length] || {pos:[]}).pos", "spreadFor(state.current.length).pos.slice(0, state.current.length)"]
];
for(const [a, b] of pairs){
  if(s.includes(b)){ done.push('5 spread call already applied'); }
  else if(s.includes(a)){ s = s.split(a).join(b); done.push('5 spread call'); }
  else missed.push('5 anchor ' + a);
}

// 6 — workflow bump
const WF = '.github/workflows/check.yml';
let w = null;
if(fs.existsSync(WF)){
  w = fs.readFileSync(WF, 'utf8');
  const before = w;
  w = w.replace(/actions\/checkout@v4/g, 'actions/checkout@v5').replace(/actions\/setup-node@v4/g, 'actions/setup-node@v5');
  if(w !== before) done.push('6 workflow bump');
  else if(w.includes('actions/checkout@v5') && w.includes('actions/setup-node@v5')) done.push('6 workflow bump already applied');
  else missed.push('6 workflow actions');
}

if(missed.length){ console.log('MISSED: ' + missed.join(' | ')); process.exit(1); }
fs.writeFileSync(FILE, s);
if(w !== null) fs.writeFileSync(WF, w);
console.log('applied: ' + done.join(' | '));
