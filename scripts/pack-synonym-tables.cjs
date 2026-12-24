#!/usr/bin/env node
// Pack large string->string dictionaries and string lists into single
// string literals decoded by src/utils/packedTables.ts (bundle team C,
// 2026-12-23). Re-run after adding new synonym tables to a packed file:
//
//   node scripts/pack-synonym-tables.cjs src/utils/lessonUtils.ts ...
//
// Safety rules (a table is packed only if ALL hold):
// - object literal: >=16 properties, >800 chars (config objects stay readable), every property a plain
//   assignment with a string/identifier/numeric key and a string value;
// - array literal: >=16 elements, >800 chars, every element a string;
// - no duplicate keys, no __proto__/constructor/prototype keys; the
//   two separator characters are picked per table from candidates
//   absent from its content (see packedTables.ts for the format);
// - not the operand of `as const` (literal-union types must survive).
// Callers must not mutate packed tables (the decoder caches and shares
// the decoded object/array). Verify with grep before packing a new file.
const ts = require('typescript');
const fs = require('fs');
const path = require('path');

const isStr = (n) => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);
const SEP_CANDIDATES = ['~', '^', '|', '`', '\t', '\n', '\u0001', '\u0002'];
function pickSeps(content, count) {
  const seps = SEP_CANDIDATES.filter((c) => !content.includes(c));
  return seps.length >= count ? seps.slice(0, count) : null;
}

function packFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(
    file, src, ts.ScriptTarget.Latest, true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const replacements = [];
  let usedDict = false;
  let usedList = false;

  function visit(node) {
    const parent = node.parent;
    const asConst = parent && ts.isAsExpression(parent) &&
      ts.isTypeReferenceNode(parent.type) && parent.type.typeName.text === 'const';
    if (!asConst && ts.isObjectLiteralExpression(node) &&
        node.properties.length >= 16 && node.end - node.pos > 800) {
      const pairs = [];
      let ok = true;
      const seen = new Set();
      for (const p of node.properties) {
        if (!ts.isPropertyAssignment(p) || !isStr(p.initializer)) { ok = false; break; }
        let k;
        if (isStr(p.name) || ts.isNumericLiteral(p.name) || ts.isIdentifier(p.name)) k = p.name.text;
        else { ok = false; break; }
        const v = p.initializer.text;
        if (seen.has(k) ||
            k === '__proto__' || k === 'constructor' || k === 'prototype') { ok = false; break; }
        seen.add(k);
        pairs.push([k, v]);
      }
      const seps = ok && pickSeps(pairs.flat().join(''), 2);
      if (ok && seps) {
        const [kv, entry] = seps;
        const packed = kv + entry + pairs.map(([k, v]) => k + kv + v).join(entry);
        replacements.push({
          pos: node.getStart(sf), end: node.end,
          text: `unpackStringDict(${JSON.stringify(packed)})`,
        });
        usedDict = true;
        return; // do not descend into a packed table
      }
    }
    if (!asConst && ts.isArrayLiteralExpression(node) &&
        node.elements.length >= 16 && node.end - node.pos > 800 &&
        node.elements.every(isStr)) {
      const items = node.elements.map((e) => e.text);
      const seps = pickSeps(items.join(''), 1);
      if (seps) {
        replacements.push({
          pos: node.getStart(sf), end: node.end,
          text: `unpackStringList(${JSON.stringify(seps[0] + items.join(seps[0]))})`,
        });
        usedList = true;
        return;
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);

  if (!replacements.length) {
    console.log(file, 'nothing to pack');
    return;
  }
  let out = src;
  for (const r of replacements.sort((a, b) => b.pos - a.pos)) {
    out = out.slice(0, r.pos) + r.text + out.slice(r.end);
  }
  if (!out.includes('packedTables')) {
    const rel = path.relative(path.dirname(path.resolve(file)),
      path.resolve('src/utils/packedTables')).split(path.sep).join('/');
    const spec = rel.startsWith('.') ? rel : './' + rel;
    const names = [usedDict && 'unpackStringDict', usedList && 'unpackStringList']
      .filter(Boolean).join(', ');
    const importLine = `import { ${names} } from '${spec}';\n`;
    const firstImport = out.match(/^import[\s\S]*?;\n/m);
    out = firstImport
      ? out.slice(0, firstImport.index) + importLine + out.slice(firstImport.index)
      : importLine + out;
  }
  fs.writeFileSync(file, out);
  console.log(file, 'packed', replacements.length, 'tables,',
    src.length, '->', out.length, 'chars');
}

for (const f of process.argv.slice(2)) packFile(f);
