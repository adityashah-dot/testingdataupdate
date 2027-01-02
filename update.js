/*
  DegreeFYD: college pages 2027 update (sirf TESTING database)

  10 college ka batch (439 college = 44 batch):
    node update.js check batch 1       -> kuch nahi badalta, sirf batata hai
    node update.js apply batch 1       -> college 1 se 10 badalta hai
    node update.js undo  batch 1       -> college 1 se 10 wapas purane

  Ek college (number "743 Pages Final List" ka PDF no. hai):
    node update.js check college 327   -> NIT Trichy
    node update.js apply college 327
    node update.js undo  college 327

  Sab college ek saath (439):
    node update.js check all
    node update.js apply all
    node update.js undo  all

  Kitna hua, kitna baaki:
    node update.js status
*/
const fs = require('fs');
const path = require('path');

const DB_NAME = 'Test-B2c_degreeFyd'; // sirf isi database par chalega
const PATCH = path.join(__dirname, 'changes.json');
const BACKUP = path.join(__dirname, 'backup');

const get = (o, p) => p.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

// Agar field ki jagah badal gayi ho to document mein wahi poora text dhoondho.
// Ek hi jagah mile tabhi use karo, warna chhod do.
function findPath(doc, text) {
  const hits = [];
  (function walk(v, p) {
    if (typeof v === 'string') { if (v === text) hits.push(p); return; }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, p ? `${p}.${i}` : `${i}`));
    if (v && typeof v === 'object' && !v._bsontype && !(v instanceof Date)) {
      for (const k of Object.keys(v)) if (!(p === '' && k === 'seo')) walk(v[k], p ? `${p}.${k}` : k);
    }
  })(doc, '');
  return hits.length === 1 ? hits[0] : null;
}

const DEC_START = new Date('2026-11-30T18:30:00.000Z'); // 2026-12-01 00:00:00 IST
const DEC_END = new Date('2026-12-31T18:29:59.999Z');   // 2026-12-31 23:59:59.999 IST

function isInDec2026(val) {
  if (val == null) return false;
  const d = val instanceof Date ? val : new Date(val);
  return !Number.isNaN(d.getTime()) && d >= DEC_START && d <= DEC_END;
}

function randomDec2026Date() {
  const day = 1 + Math.floor(Math.random() * 31);      // Dec 1 - Dec 31
  const istHour = 9 + Math.floor(Math.random() * 11);  // 09:00 - 19:59 IST
  const min = Math.floor(Math.random() * 60);
  const sec = Math.floor(Math.random() * 60);
  const ms = Math.floor(Math.random() * 1000);
  // Convert IST to UTC (-05:30)
  return new Date(Date.UTC(2026, 11, day, istHour - 5, min - 30, sec, ms));
}

function planDateAdjustment(doc, slug, decDateBySlug) {
  const set = {}, old = {};
  const needUpdatedAt = !isInDec2026(doc.updatedAt);
  const needModifiedDate = doc.modifiedDate !== undefined && !isInDec2026(doc.modifiedDate);
  if (!needUpdatedAt && !needModifiedDate) return { set, old, needsChange: false };

  let target = decDateBySlug.get(slug);
  if (!target) {
    target = randomDec2026Date();
    decDateBySlug.set(slug, target);
  }
  if (needUpdatedAt) {
    set.updatedAt = target;
    old.updatedAt = doc.updatedAt ?? null;
  }
  if (needModifiedDate) {
    set.modifiedDate = target;
    old.modifiedDate = doc.modifiedDate;
  }
  return { set, old, needsChange: true };
}

// Database ki date fields (updatedAt, updated_at, createdAt, modifiedDate, publishedAt...)
const DATE_FIELD = /(^|\.)([a-z]*_?(updated|created|modified|published|deleted|approved|edited)[a-z]*|[a-zA-Z_]*(At|_at|Date|_date)|date|timestamp)$/;

function plan(doc, fields) {
  const set = {}, old = {}, missing = [];
  let already = 0;
  for (const [p, [from, to]] of Object.entries(fields)) {
    if (DATE_FIELD.test(p)) continue; // updatedAt, createdAt, modifiedDate jaisi date fields kabhi nahi badalni
    const now = get(doc, p);
    if (now === to) { already++; continue; }
    const at = now === from ? p : findPath(doc, from);
    if (!at || DATE_FIELD.test(at)) { missing.push(p); continue; }
    if (set[at] !== undefined) continue;
    set[at] = to; old[at] = from;
  }
  return { set, old, missing, already };
}

// Link mein "test" hona zaroori hai (database ka naam, ya naam na ho to server ka naam).
// Username, password aur ? ke baad wali cheezein nahi dekhi jaati.
const TEST = /(^|[^a-z])test/i;
function linkCheck(uri) {
  const m = /^mongodb(?:\+srv)?:\/\/(.+)$/i.exec(String(uri || '').trim());
  if (!m) return { ok: false, why: 'The link is not a MongoDB link.' };
  const [head, ...opt] = m[1].split('?');
  if (!head.includes('@') && opt.join('?').includes('@')) return { ok: false, why: 'The link could not be read safely.' };
  const main = head.slice(head.lastIndexOf('@') + 1), cut = main.indexOf('/');
  const hosts = (cut < 0 ? main : main.slice(0, cut)).split(','), db = cut < 0 ? '' : main.slice(cut + 1);
  if (db) return TEST.test(db) ? { ok: true, by: 'database name' } : { ok: false, why: 'The database name in the link does not contain "test".' };
  return hosts.every((h) => TEST.test(h)) ? { ok: true, by: 'server name' } : { ok: false, why: 'The link has no database name, and the server name does not contain "test".' };
}

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const COLLEGES = () => readJson('colleges.json');

function pick(kind, n) {
  const all = COLLEGES();
  if (kind === 'all') return all;
  if (kind === 'college') return all.filter((c) => c.no === n);
  if (kind === 'batch') return all.filter((c) => c.no > (n - 1) * 10 && c.no <= n * 10);
  return [];
}

async function load(db, names, slugs) {
  const out = {};
  for (const name of names) {
    out[name] = {};
    for (let i = 0; i < slugs.length; i += 50) {
      const q = { slug: { $in: slugs.slice(i, i + 50) }, isDeleted: { $ne: true } };
      for (const d of await db.collection(name).find(q).toArray()) (out[name][d.slug] = out[name][d.slug] || []).push(d);
    }
  }
  return out;
}

async function run(db, mode, colleges, log = console.log) {
  const changes = readJson('changes.json');
  const have = new Set((await db.listCollections().toArray()).map((c) => c.name));
  const names = Object.keys(changes).filter((n) => { if (!have.has(n)) log(`Collection nahi mili: ${n} (chhod di)`); return have.has(n); });
  if (!names.length) { log('Dono collection nahi mili, kuch nahi kiya.'); return null; }
  fs.mkdirSync(BACKUP, { recursive: true });

  if (mode === 'undo') {
    const want = new Set(colleges.flatMap((c) => c.pages));
    let n = 0, skip = 0;
    for (const f of fs.readdirSync(BACKUP).filter((x) => x.endsWith('.json')).sort().reverse()) {
      const b = readJson(path.join('backup', f));
      if (b.undone || !want.has(b.slug)) continue;
      let ok = true;
      for (const [p, from] of Object.entries(b.old)) {
        const isDateKey = p === 'updatedAt' || p === 'modifiedDate';
        const matchVal = isDateKey && typeof b.set[p] === 'string' ? new Date(b.set[p]) : b.set[p];
        const restoreVal = isDateKey && typeof from === 'string' ? new Date(from) : from;
        // sirf tab wapas karo jab wahan abhi bhi humara daala hua text/date ho
        const r = await db.collection(b.collection).updateOne({ slug: b.slug, [p]: matchVal }, { $set: { [p]: restoreVal } });
        if (r.matchedCount) n++; else { skip++; ok = false; log(`  chhoda: ${b.slug} ${p}`); }
      }
      if (ok) fs.writeFileSync(path.join(BACKUP, f), JSON.stringify({ ...b, undone: true }));
    }
    log(`UNDO: ${n} jagah purana text wapas aa gaya, ${skip} chhodi (baad mein kisi ne badli thi).`);
    return { n, skip };
  }

  const docs = await load(db, names, colleges.flatMap((c) => c.pages));
  const decDateBySlug = new Map();
  const T = { colleges: 0, full: 0, pages: 0, total: 0, right: 0, todo: 0, missing: 0, noPage: 0, dateKeep: 0, dateChange: 0 };
  const rows = [];
  const line = (a, b, c, d, e) => log(`${String(a).padEnd(5)}${String(b).slice(0, 38).padEnd(40)}${String(c).padEnd(8)}${String(d).padEnd(12)}${e}`);
  if (mode !== 'status') line('No.', 'College', 'Pages', mode === 'check' ? 'Badlega' : 'Sahi text', 'Haal');
  for (const c of colleges) {
    let total = 0, right = 0, todo = 0, missing = 0, noPage = 0;
    const seen = new Set();
    for (const name of names) for (const s of c.pages) {
      const fields = changes[name][s];
      if (!fields) continue; // is collection mein ye page nahi hota
      const d = docs[name][s] || [];
      if (d.length !== 1) { noPage++; rows.push([c.no, c.name, name, s, d.length ? 'ek se zyada page' : 'page nahi mila', '', '']); continue; }
      seen.add(s);
      const datePlan = planDateAdjustment(d[0], s, decDateBySlug);
      if (datePlan.needsChange) T.dateChange++;
      else T.dateKeep++;
      let r = plan(d[0], fields);
      for (let pass = 0; mode === 'apply' && pass < 3 && Object.keys(r.set).length; pass++) {
        const file = path.join(BACKUP, `${Date.now()}_${pass}_${name}_${s.replace(/[^\w.-]+/g, '__')}.json`);
        fs.writeFileSync(file, JSON.stringify({ collection: name, slug: s, old: r.old, set: r.set })); // pehle backup
        const u = await db.collection(name).updateOne({ _id: d[0]._id, ...r.old }, { $set: r.set });
        if (u.matchedCount !== 1) fs.unlinkSync(file);
        r = plan(await db.collection(name).findOne({ _id: d[0]._id }), fields); // database se dobara padhkar check
      }
      if (mode === 'apply' && datePlan.needsChange) {
        const file = path.join(BACKUP, `${Date.now()}_date_${name}_${s.replace(/[^\w.-]+/g, '__')}.json`);
        fs.writeFileSync(file, JSON.stringify({ collection: name, slug: s, old: datePlan.old, set: datePlan.set }));
        const uDate = await db.collection(name).updateOne({ _id: d[0]._id, ...datePlan.old }, { $set: datePlan.set });
        if (uDate.matchedCount !== 1) fs.unlinkSync(file);
      }
      total += Object.keys(fields).length; right += r.already; missing += r.missing.length; todo += Object.keys(r.set).length;
      r.missing.forEach((p) => rows.push([c.no, c.name, name, s, 'text match nahi hua', p, fields[p][0].replace(/<[^>]+>/g, ' ').slice(0, 200)]));
    }
    const full = right === total && !noPage;
    T.colleges++; T.full += full; T.pages += seen.size; T.total += total; T.right += right; T.todo += todo; T.missing += missing; T.noPage += noPage;
    c.full = full; c.right = right;
    if (mode === 'status') continue;
    const prob = [missing && `${missing} match nahi hue`, noPage && `${noPage} page nahi mile`, mode === 'apply' && todo && `${todo} baaki`].filter(Boolean).join(', ');
    line(c.no, c.name, `${seen.size}/${c.pages.length}`, mode === 'check' ? todo : `${right}/${total}`, prob ? `DEKHO: ${prob}` : !total ? 'ISME KUCH BADALNA NAHI' : full ? 'POORA HO GAYA' : 'theek hai');
  }
  if (mode === 'status') {
    const left = [];
    for (let b = 1; b <= Math.ceil(COLLEGES().length / 10); b++) {
      const g = colleges.filter((c) => Math.ceil(c.no / 10) === b), n = g.filter((c) => c.full).length;
      if (g.some((c) => c.right) ) log(`Batch ${String(b).padEnd(4)} ${n}/${g.length} college poore${n < g.length ? '  baaki: ' + g.filter((c) => !c.full).map((c) => `${c.no} ${c.name}`).join(', ') : ''}`);
      else left.push(b);
    }
    log(`\nPoore ho gaye: ${T.full} / ${T.colleges} college`);
    if (left.length) log(`Abhi shuru nahi hue batch: ${left.join(', ')}`);
    return T;
  }
  if (colleges.length > 1) {
    log(`\nTOTAL: ${T.pages} pages found | ${T.right} texts updated | ${T.todo} ${mode === 'check' ? 'will change' : 'pending'} | ${T.missing} did not match | ${T.noPage} pages not found (both tables)`);
    log(`DATES (Dec 2026 rule): ${T.dateKeep} docs already in Dec 2026 (untouched) | ${T.dateChange} docs outside Dec 2026 (${mode === 'check' ? 'will adjust to Dec 2026' : 'adjusted to Dec 2026'})`);
  }
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  fs.writeFileSync(path.join(__dirname, 'report.csv'), '\ufeff' + [['No.', 'College', 'collection', 'page', 'kya hua', 'field', 'purana text'], ...rows].map((r) => r.map(q).join(',')).join('\n'));
  log(mode === 'check' ? '\nYe sirf CHECK tha, kuch nahi badla.' : `\nPoore ho gaye: ${T.full} / ${T.colleges} college`);
  if (rows.length) log(`${rows.length} cheezein dekhni hain, list report.csv mein hai.`);
  return T;
}

module.exports = { linkCheck, run, plan, findPath, pick, COLLEGES, DB_NAME };

if (require.main === module) (async () => {
  require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
  const [mode, kind, num] = process.argv.slice(2);
  const colleges = mode === 'status' ? COLLEGES() : pick(kind, Number(num));
  if (!['check', 'apply', 'undo', 'status'].includes(mode) || !colleges.length) {
    console.log('Aise chalao:\n  node update.js check batch 1\n  node update.js apply batch 1\n  node update.js undo batch 1\n  node update.js check college 327\n  node update.js check all\n  node update.js apply all\n  node update.js status\n(batch 1 se 44, college 1 se 439)');
    process.exit(1);
  }
  const uri = process.env.MONGO_URI;
  if (!uri) { console.log('.env file mein MONGO_URI nahi mila.'); process.exit(1); }
  const safe = linkCheck(uri);
  if (!safe.ok || !TEST.test(DB_NAME)) {
    console.log(`STOPPED: this is not a test database link. Nothing was connected or changed.\nReason: ${safe.why || 'The database name in the script does not contain "test".'}\nAsk your senior for the testing link, with the database name in it.`);
    process.exit(1);
  }
  console.log(`Test link check: OK ("test" found in the ${safe.by})`);
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    console.log(`Database: ${DB_NAME}`);
    await run(client.db(DB_NAME), mode, colleges);
  } catch (e) {
    // connection link ya password kabhi print mat karo
    console.log('Error:', String(e.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '[link hidden]'));
    process.exitCode = 1;
  } finally { await client.close(); }
})();
