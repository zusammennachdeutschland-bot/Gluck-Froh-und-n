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

// Pill sits fully inside dock height: 36px tall, centred.
assert.ok(nav.includes('-mt-[18px] h-9'), 'pill 36px tall, centred in dock');
assert.ok(!nav.includes('-mt-5 h-10 w-10'), 'oversized 40px circle gone');

// Width adapts to tab width, clamped so it never touches the dock edge
// (full width and shrunk 74% alike).
assert.ok(nav.includes('Math.max(34, Math.min(52, b.width - 4))'), 'pill width clamped to tab');
assert.ok(nav.includes('pillGeometry'), 'geometry measured from tab rects');

// Inner horizontal padding: first/last pill inset from dock edge.
assert.ok(nav.includes('px-2 sm:px-2.5 py-1.5'), 'dock inner padding insets edge tabs');

// Active icon is primary-fg (white on theme fill, flips on white accent),
// in both tab groups; badge inverts on the active tab for contrast.
assert.equal((nav.match(/\? 'text-primary-fg'/g) || []).length, 2, 'active icon primary-fg both groups');
assert.ok(nav.includes("'bg-primary-fg text-primary'"), 'badge inverts on active pill');
assert.ok(nav.includes("'bg-primary text-primary-fg'"), 'badge theme-filled when inactive');

// Morph + shadow preserved.
assert.ok(nav.includes('DOCK_COMPACT_WIDTH'), 'shrunk state preserved');
assert.ok(nav.includes('shadow-[0_14px_36px'), 'dock shadow preserved');

console.log('dock selected pill tests passed');
