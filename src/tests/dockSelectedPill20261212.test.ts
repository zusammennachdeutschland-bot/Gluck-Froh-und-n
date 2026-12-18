import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

console.log('--- Dock selected pill (filled, alternative A) tests ---');

const here = dirname(fileURLToPath(import.meta.url));
const nav = readFileSync(join(here, '../components/BottomNav.tsx'), 'utf8');
const css = readFileSync(join(here, '../index.css'), 'utf8');

// Filled theme pill: solid --primary, no pale glass tint.
const pillCss = css.slice(css.indexOf('.liquid-glass-pill'));
assert.ok(pillCss.includes('background: var(--primary);'), 'pill is solid theme-filled');
assert.ok(!pillCss.slice(0, 400).includes('16%, transparent'), 'no pale glass tint left');

// Pill sits fully inside dock height: 34px tall, centred.
assert.ok(nav.includes('-mt-[17px] h-[34px]'), 'pill 34px tall, centred in dock');
assert.ok(!nav.includes('-mt-5 h-10 w-10'), 'oversized 40px circle gone');

// Percentage geometry, no DOM measuring / per-frame re-seating (the
// measured pill drifted and flickered during the morph).
assert.ok(nav.includes('dockPillGeometry'), 'percentage pill geometry');
assert.ok(!nav.includes('getBoundingClientRect'), 'no rect measuring in dock');
assert.ok(!nav.includes('requestAnimationFrame(follow)'), 'no per-frame pill follow');

// Active icon is primary-fg (white on theme fill, flips on white accent),
// in both tab groups; badge inverts on the active tab for contrast.
assert.equal((nav.match(/\? 'text-primary-fg'/g) || []).length, 2, 'active icon primary-fg (dock + long-press menu)');
assert.ok(nav.includes("'bg-primary-fg text-primary'"), 'badge inverts on active pill');
assert.ok(nav.includes("'bg-primary text-primary-fg'"), 'badge theme-filled when inactive');

// Morph + shadow preserved.
assert.ok(nav.includes('dockScaleForProgress'), 'shrunk state preserved (interpolated uniform transform scale)');
assert.ok(nav.includes('shadow-[0_14px_36px'), 'dock shadow preserved');

console.log('dock selected pill tests passed');
