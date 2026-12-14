// Packed-table top-10 word frequency.
//
// The input is lowercase a-z words separated by whitespace, so a word of
// up to eleven letters packs exactly into one Number in base 27 (each
// letter contributes 1..26, so the packing is injective and the length is
// implicit): 27^11 < 2^53, hence no precision is lost. Counting then needs
// no string allocation per occurrence: one pass over the raw bytes builds
// the packed key, and an open-addressing table in typed arrays holds the
// key, count, and the offset/length of the word's first occurrence (the
// offset is only read back for the final top ten, and to verify identity
// for words longer than eleven letters).
//
// Words longer than eleven letters switch to a rolling 32-bit hash for
// slot placement, stored negated so it can never collide with a packed
// key, and identity is always confirmed by comparing the actual bytes
// against the stored first occurrence. Hash collisions therefore cost a
// probe step, never a merged count.
const fs = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inDir)[0];
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;

// Table sized from the input length: distinct words in prose-like text run
// well under one per twelve bytes, and the table grows if that ever fails.
let cap = 4096;
while (cap < n / 12) cap *= 2;
let mask = cap - 1;
let keys = new Float64Array(cap); // 0 = empty, >0 packed key, <0 long-word hash
let counts = new Uint32Array(cap);
let offs = new Uint32Array(cap);
let lens = new Uint16Array(cap);
let distinct = []; // slot index of every distinct word, in first-seen order

function scramble(key) {
  // The packed key modulo 2^32 already mixes every letter (27 is odd);
  // two multiply-xorshift rounds spread it over the table.
  let h = Math.imul(key | 0, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h;
}

function grow() {
  const oldKeys = keys, oldCounts = counts, oldOffs = offs, oldLens = lens;
  const oldDistinct = distinct;
  cap *= 2;
  mask = cap - 1;
  keys = new Float64Array(cap);
  counts = new Uint32Array(cap);
  offs = new Uint32Array(cap);
  lens = new Uint16Array(cap);
  distinct = [];
  for (let i = 0; i < oldDistinct.length; i++) {
    const s = oldDistinct[i];
    const k = oldKeys[s];
    let slot = (k > 0 ? scramble(k) : (-k - 1) | 0) & mask;
    while (keys[slot] !== 0) slot = (slot + 1) & mask;
    keys[slot] = k;
    counts[slot] = oldCounts[s];
    offs[slot] = oldOffs[s];
    lens[slot] = oldLens[s];
    distinct.push(slot);
  }
}

// Word-at-a-time scan. Letters are 97..122 and every whitespace byte
// (tab, LF, CR, space) is at most 32, so one comparison separates word
// bytes from separators. The first eleven letters pack into the key; a
// twelfth letter switches the word to the rolling-hash path.
let i = 0;
while (i < n) {
  while (i < n && buf[i] <= 32) i++;
  if (i >= n) break;
  const start = i;
  let key = 0;
  let j = 0;
  while (j < 11 && i < n && buf[i] > 32) {
    key = key * 27 + (buf[i] - 96);
    i++;
    j++;
  }
  let hash = 0;
  if (i < n && buf[i] > 32) {
    hash = 0x811c9dc5;
    for (let t = start; t < i; t++) hash = Math.imul(hash ^ buf[t], 0x01000193);
    while (i < n && buf[i] > 32) {
      hash = Math.imul(hash ^ buf[i], 0x01000193);
      i++;
    }
  }
  const len = i - start;
  let storeKey, h;
  if (len < 12) {
    storeKey = key;
    // scramble(key), inlined: this runs once per word occurrence.
    h = Math.imul(key | 0, 0x9e3779b1);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
  } else {
    h = hash ^ Math.imul(len, 0x27d4eb2f);
    storeKey = -(h >>> 0) - 1;
  }
  let slot = h & mask;
  for (;;) {
    const k = keys[slot];
    if (k === 0) {
      if (distinct.length * 10 > cap * 7) {
        grow();
        slot = h & mask;
        while (keys[slot] !== 0) slot = (slot + 1) & mask;
      }
      keys[slot] = storeKey;
      counts[slot] = 1;
      offs[slot] = start;
      lens[slot] = len;
      distinct.push(slot);
      break;
    }
    if (k === storeKey) {
      if (len < 12) {
        counts[slot]++;
        break;
      }
      if (lens[slot] === len) {
        const o = offs[slot];
        let same = true;
        for (let t = 0; t < len; t++) {
          if (buf[o + t] !== buf[start + t]) { same = false; break; }
        }
        if (same) {
          counts[slot]++;
          break;
        }
      }
    }
    slot = (slot + 1) & mask;
  }
}

// Lexicographic byte order between two stored words; a word that begins
// another comes first, which the length difference gives at the end.
function lexCompare(a, b) {
  const ao = offs[a], bo = offs[b];
  const al = lens[a], bl = lens[b];
  const m = al < bl ? al : bl;
  for (let j = 0; j < m; j++) {
    const d = buf[ao + j] - buf[bo + j];
    if (d !== 0) return d;
  }
  return al - bl;
}

let top;
if (distinct.length <= 10) {
  top = distinct.slice().sort((a, b) => counts[b] - counts[a] || lexCompare(a, b));
} else {
  // First find the 10th-highest count, keeping only ten numbers.
  const topCounts = new Array(10).fill(0);
  for (let i = 0; i < distinct.length; i++) {
    const ct = counts[distinct[i]];
    if (ct > topCounts[9]) {
      let j = 9;
      while (j > 0 && topCounts[j - 1] < ct) {
        topCounts[j] = topCounts[j - 1];
        j--;
      }
      topCounts[j] = ct;
    }
  }
  const threshold = topCounts[9];
  const greater = [];
  const tied = [];
  for (let i = 0; i < distinct.length; i++) {
    const s = distinct[i];
    const ct = counts[s];
    if (ct > threshold) greater.push(s);
    else if (ct === threshold) tied.push(s);
  }
  greater.sort((a, b) => counts[b] - counts[a] || lexCompare(a, b));
  // Of the words tied at the threshold count, only the lexicographically
  // first few are written; keep that many, in order, in one scan.
  const need = 10 - greater.length;
  const chosen = [];
  for (let i = 0; i < tied.length; i++) {
    const s = tied[i];
    if (chosen.length === need && lexCompare(s, chosen[need - 1]) >= 0) continue;
    let j = chosen.length < need ? chosen.length : need - 1;
    while (j > 0 && lexCompare(s, chosen[j - 1]) < 0) {
      chosen[j] = chosen[j - 1];
      j--;
    }
    chosen[j] = s;
  }
  top = greater.concat(chosen);
}

let out = '';
for (let i = 0; i < top.length; i++) {
  const s = top[i];
  out += buf.toString('latin1', offs[s], offs[s] + lens[s]) + ' ' + counts[s] + '\n';
}
const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
fs.writeFileSync(outDir + '/' + outName, out);
