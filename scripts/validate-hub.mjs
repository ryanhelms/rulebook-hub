#!/usr/bin/env node
// Validates rulebook-hub.json (v1/v2), pack inheritance (including cross-hub <parent>:<pack>),
// rule frontmatter, and executable policy JSON documents.

import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const VALID_MODES = new Set(['always', 'glob', 'on-demand', 'manual']);
const errors = [];

const manifestPath = path.join(ROOT, 'rulebook-hub.json');
if (!fs.existsSync(manifestPath)) {
  console.error('Missing rulebook-hub.json');
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
if (!manifest.name || ![1, 2].includes(manifest.version)) {
  errors.push('rulebook-hub.json must specify version: 1 or 2 and a non-empty name');
}
const declaredParents = new Set(
  (manifest.extends ?? []).map((e) => (typeof e === 'string' ? e.split(':')[0] : e?.name)).filter(Boolean),
);

function walkFiles(dir, ext, prefix = '') {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkFiles(abs, ext, rel));
    else if (ent.isFile() && ent.name.endsWith(ext)) out.push({ rel, abs });
  }
  return out;
}

const ruleFiles = walkFiles(path.join(ROOT, 'rules'), '.md');
const ruleSet = new Set(ruleFiles.map((r) => r.rel));
const policyFiles = walkFiles(path.join(ROOT, 'policies'), '.json');
const policySet = new Set(policyFiles.map((p) => p.rel));

for (const r of ruleFiles) {
  const raw = fs.readFileSync(r.abs, 'utf8');
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!m) {
    errors.push(`rules/${r.rel}: missing YAML frontmatter`);
    continue;
  }
  const fm = m[1];
  const modeMatch = fm.match(/^mode:\s*([^\s#]+)/m);
  const descMatch = fm.match(/^description:\s*(.+)/m);
  if (!modeMatch || !VALID_MODES.has(modeMatch[1].replace(/^['"]|['"]$/g, ''))) {
    errors.push(`rules/${r.rel}: missing or invalid mode`);
  }
  if (!descMatch) {
    errors.push(`rules/${r.rel}: missing description`);
  }
  if (modeMatch?.[1] === 'glob' && !/^paths:/m.test(fm)) {
    errors.push(`rules/${r.rel}: mode=glob requires paths`);
  }
}

for (const p of policyFiles) {
  try {
    const obj = JSON.parse(fs.readFileSync(p.abs, 'utf8'));
    if (!obj.id || !Array.isArray(obj.rules)) {
      errors.push(`policies/${p.rel}: must specify string "id" and array "rules"`);
    }
  } catch (err) {
    errors.push(`policies/${p.rel}: invalid JSON (${err.message})`);
  }
}

const packs = new Map();
const packsDir = path.join(ROOT, 'packs');
if (fs.existsSync(packsDir)) {
  for (const f of fs.readdirSync(packsDir).filter((n) => n.endsWith('.json')).sort()) {
    const obj = JSON.parse(fs.readFileSync(path.join(packsDir, f), 'utf8'));
    const name = obj.name || f.replace(/\.json$/, '');
    packs.set(name, obj);
    for (const rel of obj.rules ?? []) {
      if (!ruleSet.has(rel)) errors.push(`packs/${f}: referenced rule "rules/${rel}" does not exist`);
    }
    for (const pol of obj.policies ?? []) {
      const clean = pol.endsWith('.json') ? pol : `${pol}.json`;
      if (!policySet.has(clean)) errors.push(`packs/${f}: referenced policy "policies/${clean}" does not exist`);
    }
  }
}

function resolvePack(name, stack = []) {
  if (stack.includes(name)) {
    errors.push(`Circular pack extends: ${[...stack, name].join(' -> ')}`);
    return [];
  }
  const p = packs.get(name);
  if (!p) {
    errors.push(`Unknown parent pack "${name}" referenced from ${stack.at(-1)}`);
    return [];
  }
  const out = new Set();
  for (const parent of p.extends ?? []) {
    if (parent.includes(':')) {
      const parentHub = parent.split(':')[0];
      if (!declaredParents.has(parentHub)) {
        errors.push(`Cross-hub pack "${parent}" references undeclared parent hub "${parentHub}"`);
      }
      continue;
    }
    for (const r of resolvePack(parent, [...stack, name])) out.add(r);
  }
  for (const r of p.rules ?? []) out.add(r);
  return [...out];
}

for (const name of packs.keys()) resolvePack(name);

if (errors.length > 0) {
  console.error('Hub validation failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}
console.log(
  `Hub "${manifest.name}" (v${manifest.version}) valid: ${ruleFiles.length} local rules, ${policyFiles.length} local policies across ${packs.size} packs (extends: ${[...declaredParents].join(', ') || 'none'}).`,
);
