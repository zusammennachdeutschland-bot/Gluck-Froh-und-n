/**
 * Review23 team10 (MCP/SECURITY/SERVER).
 *  - Link credentials (shortId/shareToken) and attemptSecret compare
 *    in constant time, not === / !== prefix timing.
 *  - Groq upstream replies are read bounded (1MB), never upstream.json().
 *  - Permissions-Policy present and identical in server.ts + vercel.json.
 * NOTE: not registered in package.json (integrator owns it).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; }
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

const { credentialEquals, isHomeworkLinkAuthorized, readBoundedUpstreamJson, BOODY_GROQ_UPSTREAM_MAX_BYTES } =
  await import('../api/expressApp.js');
const { attemptSecretEquals } = await import('../server/firebaseAdmin.js');

assert.equal(credentialEquals('AbC123x', 'AbC123x'), true);
assert.equal(credentialEquals('AbC123x', 'AbC123y'), false);
assert.equal(credentialEquals('', 'AbC123x'), false);
assert.equal(credentialEquals('AbC123x', ''), false);
assert.equal(isHomeworkLinkAuthorized({ shortId: 'AbC123x' }, 'AbC123x', ''), true);
assert.equal(isHomeworkLinkAuthorized({ shortId: 'AbC123x' }, 'AbC123y', ''), false);
assert.equal(isHomeworkLinkAuthorized({ shareToken: 'tok_r23' }, '', 'tok_r23'), true);
assert.equal(isHomeworkLinkAuthorized({ shareToken: 'tok_r23' }, '', 'tok_r24'), false);
ok('link credentials: constant-time compare, same accept/reject');

assert.equal(attemptSecretEquals('secret-1', 'secret-1'), true);
assert.equal(attemptSecretEquals('secret-1', 'secret-2'), false);
assert.equal(attemptSecretEquals('', 'secret-1'), false);
ok('attemptSecret: constant-time compare');

const small = new Response(JSON.stringify({ text: 'ok' }), {
  headers: { 'content-type': 'application/json' }
});
assert.deepEqual(await readBoundedUpstreamJson(small), { text: 'ok' });
const huge = new Response('x'.repeat(BOODY_GROQ_UPSTREAM_MAX_BYTES + 1));
assert.equal(await readBoundedUpstreamJson(huge), null, 'oversize upstream body rejected');
const declared = new Response('{}', {
  headers: { 'content-length': String(BOODY_GROQ_UPSTREAM_MAX_BYTES + 1) }
});
assert.equal(await readBoundedUpstreamJson(declared), null, 'declared oversize rejected unread');
assert.equal(await readBoundedUpstreamJson(new Response('not json')), null);
ok('Groq upstream JSON read is bounded at 1MB');

const expressSrc = read('src/api/expressApp.ts');
assert.equal((expressSrc.match(/readBoundedUpstreamJson\(upstream\)/g) || []).length, 2,
  'both Groq routes use the bounded reader');
assert.ok(!expressSrc.includes('await upstream.json()'), 'no unbounded upstream.json() left');

const PP = 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), bluetooth=(), serial=()';
assert.ok(read('server.ts').includes(`'Permissions-Policy', '${PP}'`), 'server.ts Permissions-Policy');
const vercel = JSON.parse(read('vercel.json'));
const globalHeaders = vercel.headers.find((h: any) => h.source === '/(.*)').headers;
assert.equal(
  globalHeaders.find((h: any) => h.key === 'Permissions-Policy')?.value,
  PP,
  'vercel.json Permissions-Policy identical to server.ts'
);
ok('Permissions-Policy identical in server.ts and vercel.json');

console.log(`review23McpSecurityServer20261221: ${passed} checks passed`);
