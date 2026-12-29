#!/usr/bin/env node
// Zero-dependency checks for the Inner Eye app. Run: node scripts/check.mjs
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'public', 'inner-eye');
let fails = 0;
const ok = m => console.log('ok    ' + m);
const bad = m => { fails++; console.log('FAIL  ' + m); };

// --- files ---
for (const f of ['index.html', 'manifest.webmanifest']) {
  if (existsSync(path.join(APP, f))) ok(f + ' exists'); else bad(f + ' missing');
}
for (const f of ['icon-192.png', 'icon-512.png']) {
  if (existsSync(path.join(APP, f))) ok(f + ' exists'); else bad(f + ' missing');
}

// --- manifest ---
let manifest = null;
try { manifest = JSON.parse(readFileSync(path.join(APP, 'manifest.webmanifest'), 'utf8')); }
catch (e) { bad('manifest.webmanifest is not valid JSON: ' + e.message); }
if (manifest) {
  manifest.name ? ok('manifest name') : bad('manifest has no name');
  manifest.display === 'standalone' ? ok('manifest display standalone') : bad('manifest display is not standalone');
  const sizes = new Set((manifest.icons || []).map(i => i.sizes));
  sizes.has('192x192') ? ok('manifest has 192 icon') : bad('manifest missing 192 icon');
  sizes.has('512x512') ? ok('manifest has 512 icon') : bad('manifest missing 512 icon');
}

// --- html head ---
const html = readFileSync(path.join(APP, 'index.html'), 'utf8');
html.includes('rel="manifest"') ? ok('index.html links manifest') : bad('index.html has no manifest link');

// --- _headers / CSP ---
const headers = readFileSync(path.join(ROOT, 'public', '_headers'), 'utf8');
const cspLines = headers.split('\n').filter(l => l.trim().startsWith('Content-Security-Policy:'));
if (cspLines.length === 1) ok('exactly one CSP line');
else bad('expected 1 CSP line, found ' + cspLines.length + ' (duplicates intersect and can block playback)');
const csp = cspLines[0] || '';
for (const token of [
  'frame-src https://www.youtube.com',
  'https://www.googleapis.com',
  'https://noembed.com',
  'https://accounts.google.com/gsi/client',
]) {
  csp.includes(token) ? ok('CSP allows ' + token) : bad('CSP missing: ' + token);
}
if (/^\s*!/.test(headers)) bad('_headers has a detach line; CSP should be one clean block per path');

// --- pure JS: hash + card table ---
const script = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
const start = script.indexOf('const MAJORS');
const marker = script.indexOf('IN-PAGE PLAYER');
// back up to the start of the comment banner the marker sits inside
const end = marker > 0 ? script.lastIndexOf('/*', marker) : -1;
if (start < 0 || end < 0 || end <= start) {
  bad('could not locate card tables in index.html script');
} else {
  let X = null;
  try {
    const sandbox = {};
    vm.runInNewContext(
      script.slice(start, end) +
      '\n;globalThis.__x = { fnv, cardFor, MAJORS, MINOR, SUIT_ORDER, RANKS, STARTER };',
      sandbox
    );
    X = sandbox.__x;
  } catch (e) {
    bad('card table block did not evaluate: ' + e.message);
  }
  if (X) {
    const { fnv, cardFor, MAJORS, MINOR, SUIT_ORDER, RANKS, STARTER } = X;

    // FNV-1a 32-bit test vectors — pins the hash
    const vec = [['', 2166136261], ['a', 3826002220], ['foobar', 3214735720]];
    for (const [s, want] of vec) {
      fnv(s) === want ? ok('fnv("' + s + '") stable') : bad('fnv("' + s + '") changed: ' + fnv(s));
    }

    MAJORS.length === 22 ? ok('22 major arcana') : bad('majors = ' + MAJORS.length);
    MAJORS[0].name === 'The Fool' ? ok('card order starts at The Fool') : bad('major order changed');
    MAJORS[21].name === 'The World' ? ok('card order ends at The World') : bad('major order changed');
    RANKS.length === 14 ? ok('14 ranks') : bad('ranks = ' + RANKS.length);
    SUIT_ORDER.length === 4 && SUIT_ORDER[0] === 'wands'
      ? ok('suit order wands first') : bad('suit order changed');

    const names = new Set(MAJORS.map(m => m.name));
    for (const s of SUIT_ORDER) for (let r = 0; r < 14; r++) names.add(RANKS[r] + ' of ' + s);
    names.size === 78 ? ok('78 unique card names') : bad('card names = ' + names.size);

    const a = cardFor({ title: 'Own Light (What Hearts Are For)', artist: 'Brother Ali' });
    const b = cardFor({ title: 'Own Light (What Hearts Are For)', artist: 'Brother Ali' });
    a.name === b.name ? ok('cardFor is deterministic') : bad('cardFor is not deterministic');

    const badIds = STARTER.filter(t => t.videoId && !/^[A-Za-z0-9_-]{11}$/.test(t.videoId));
    badIds.length === 0 ? ok('starter video IDs are 11 chars')
      : bad(badIds.length + ' starter video IDs are malformed');
  }
}

console.log(fails ? '\n' + fails + ' check(s) failed' : '\nall checks passed');
process.exit(fails ? 1 : 0);
