/*
  DegreeFYD: website code mein purana year badalna (2026 se 2027)

  Ye DATABASE ko nahi chhuta. Sirf frontend (Next.js) code ki files badalta hai.

    node fix-code.js check "C:\path\to\frontend"   -> kuch nahi badalta, sirf batata hai
    node fix-code.js apply "C:\path\to\frontend"   -> badalta hai (pehle backup banata hai)
    node fix-code.js undo  "C:\path\to\frontend"   -> wapas purana

  apply ke baad website ko dobara build aur deploy karna zaroori hai.
*/
const fs = require('fs');
const path = require('path');

const RULES = [
  [/Admissions Open 2026\s*([-–])\s*27(?!\d)/g, 'Admissions Open 2027$128'],
  [/Admissions 2026\s*([-–])\s*2027/g, 'Admissions 2027$12028'],
  [/View 2026 admission info/g, 'View 2027 admission info'],
];
const NAMES = ['"Admissions Open 2026-27"', '"Admissions 2026-2027"', '"View 2026 admission info"'];
const EXT = /\.(jsx?|tsx?|mjs|cjs|json|mdx?|html)$/i;
const SKIP = new Set(['node_modules', '.next', '.git', 'dist', 'build', 'out', 'coverage', '.vercel', '.turbo', 'backup']);
const BACKUP = path.join(__dirname, 'code-backup.json');

const [mode, dir] = process.argv.slice(2);
if (!['check', 'apply', 'undo'].includes(mode) || !dir) {
  console.log('Aise chalao: node fix-code.js check "C:\\path\\to\\frontend"');
  process.exit(1);
}
const root = path.resolve(dir);
if (!fs.existsSync(path.join(root, 'package.json'))) {
  console.log('Is folder mein package.json nahi hai. Frontend project ka main folder do:', root);
  process.exit(1);
}

if (mode === 'undo') {
  if (!fs.existsSync(BACKUP)) { console.log('Backup nahi mila. Kuch nahi badla.'); process.exit(1); }
  const b = JSON.parse(fs.readFileSync(BACKUP, 'utf8'));
  if (b.root !== root) { console.log('Ye backup doosre folder ka hai:', b.root); process.exit(1); }
  let back = 0;
  for (const [rel, { before, after }] of Object.entries(b.files)) {
    const f = path.join(root, rel);
    if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== after) { console.log('CHHODA (baad mein badli gayi file):', rel); continue; }
    fs.writeFileSync(f, before); back++; console.log('WAPAS:', rel);
  }
  console.log(`\n${back} file wapas purani ho gayi.`);
  process.exit(0);
}

const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(path.join(d, e.name)); }
    else if (e.isFile() && EXT.test(e.name)) files.push(path.join(d, e.name));
  }
})(root);

const total = RULES.map(() => 0);
const changed = {};
for (const f of files) {
  const before = fs.readFileSync(f, 'utf8');
  if (!before.includes('2026')) continue;
  const rel = path.relative(root, f);
  before.split('\n').forEach((line, i) => {
    let now = line;
    RULES.forEach(([re, to], k) => { total[k] += (now.match(re) || []).length; now = now.replace(re, to); });
    if (now !== line) console.log(`${rel}:${i + 1}\n   purana: ${line.trim().slice(0, 150)}\n   naya:   ${now.trim().slice(0, 150)}`);
  });
  const after = RULES.reduce((s, [re, to]) => s.replace(re, to), before);
  if (after !== before) changed[rel] = { before, after };
}

console.log('');
NAMES.forEach((n, k) => console.log(`${n}: ${total[k] ? total[k] + ' jagah mila' : 'NAHI MILA (code mein alag tarah likha hoga, mujhe batana)'}`));
const list = Object.keys(changed);
if (mode === 'check') console.log(`\n${list.length} file badlegi. Ye sirf CHECK tha, kuch nahi badla.`);
else if (!list.length) console.log('\nBadalne ko kuch nahi mila.');
else {
  if (fs.existsSync(BACKUP)) fs.renameSync(BACKUP, BACKUP.replace('.json', `-${Date.now()}.json`));
  fs.writeFileSync(BACKUP, JSON.stringify({ root, files: changed }));
  for (const rel of list) fs.writeFileSync(path.join(root, rel), changed[rel].after);
  console.log(`\n${list.length} file badal gayi. Ab website ko build aur deploy karo.`);
}
