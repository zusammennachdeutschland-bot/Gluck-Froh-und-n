import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

/**
 * Review23 ROUND20 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-19 deduped via grep): Google native-auth platform
 * detection + client-id/calendar-arg validation, parent-portal payment
 * presentation corrupt-status/cycleDue/cycle-count handling,
 * telegram-download CLI arg parsing, mirror log newline forgery.
 * Unwired: TZ=Africa/Cairo tsx src/tests/review23Round20GrainSync20261221.test.ts
 */
let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

async function main(): Promise<void> {
  const auth = await import('../shared/googleCredentialAuthPlugin');

  await check('platform: only real Android counts, iOS/Electron/web do not', () => {
    auth.__setNativeAuthTestAdapter(null);
    const setWin = (cap: any, protocol: string) => {
      (globalThis as any).window = { Capacitor: cap, location: { protocol } };
    };
    setWin({ getPlatform: () => 'android', isNativePlatform: () => true }, 'https:');
    assert.equal(auth.isAndroidNativePlatform(), true, 'android native');
    setWin({ getPlatform: () => 'ios', isNativePlatform: () => true }, 'capacitor:');
    assert.equal(auth.isAndroidNativePlatform(), false, 'iOS must not enter Android Credential Manager path');
    setWin({ getPlatform: () => 'web', isNativePlatform: () => false }, 'file:');
    assert.equal(auth.isAndroidNativePlatform(), false, 'Electron file: must not enter Android path');
    setWin(undefined, 'file:');
    assert.equal(auth.isAndroidNativePlatform(), false, 'bare file: is not Android');
    setWin(undefined, 'capacitor:');
    assert.equal(auth.isAndroidNativePlatform(), false, 'bare capacitor: (iOS scheme) is not Android');
    setWin({ isNativePlatform: () => true }, 'https:');
    assert.equal(auth.isAndroidNativePlatform(), false, 'native-without-platform (could be iOS) is not Android');
    delete (globalThis as any).window;
  });

  await check('sign-in: junk/whitespace serverClientId never replaces pinned id', async () => {
    const seen: string[] = [];
    auth.__setNativeAuthTestAdapter({
      isAndroidNative: () => true,
      signIn: async (opts) => { seen.push(opts?.serverClientId || ''); return { cancelled: true }; },
    });
    for (const bad of ['   ', 'junk', 'evil.example.com', '123-abc.apps.googleusercontent.com.evil.com', 'REPLACE_WITH_ID']) {
      await auth.invokeNativeGoogleCredentialSignIn({ serverClientId: bad });
      assert.equal(seen[seen.length - 1], auth.GOOGLE_WEB_CLIENT_ID, `bad id ${JSON.stringify(bad)} falls back to pinned`);
    }
    const legit = '123456789-abcdef0123.apps.googleusercontent.com';
    await auth.invokeNativeGoogleCredentialSignIn({ serverClientId: `  ${legit}  ` });
    assert.equal(seen[seen.length - 1], legit, 'well-formed id kept, trimmed');
    auth.__setNativeAuthTestAdapter(null);
  });

  await check('calendar authorize: whitespace/junk email, scope, stale token sanitized', async () => {
    let seen: any = null;
    auth.__setNativeAuthTestAdapter({
      isAndroidNative: () => true,
      authorizeCalendar: async (opts) => { seen = opts; return { cancelled: false }; },
    });
    await auth.invokeNativeGoogleCalendarAuthorize({
      accountEmail: '  not an email\n', scope: ' https://evil.example/auth ',
      staleAccessToken: ' tok en ', silentOnly: true,
    });
    assert.equal(seen.accountEmail, undefined, 'junk email dropped to account picker');
    assert.equal(seen.scope, 'https://www.googleapis.com/auth/calendar.events', 'junk scope replaced by app scope');
    assert.equal(seen.staleAccessToken, undefined, 'token with internal whitespace dropped');
    assert.equal(seen.silentOnly, true, 'booleans untouched');
    await auth.invokeNativeGoogleCalendarAuthorize({
      accountEmail: '  teacher@example.com ', scope: ' https://www.googleapis.com/auth/calendar.readonly ',
      staleAccessToken: ' ya29.token ',
    });
    assert.equal(seen.accountEmail, 'teacher@example.com');
    assert.equal(seen.scope, 'https://www.googleapis.com/auth/calendar.readonly');
    assert.equal(seen.staleAccessToken, 'ya29.token');
    auth.__setNativeAuthTestAdapter(null);
  });

  await check('clear-token/revoke: whitespace/junk never reaches native', async () => {
    const calls: string[] = [];
    auth.__setNativeAuthTestAdapter({
      isAndroidNative: () => true,
      clearCalendarToken: async (o) => { calls.push(`clear:${o.accessToken}`); return { cleared: true }; },
      revokeCalendarAccess: async (o) => { calls.push(`revoke:${o.accountEmail}:${o.scope}`); return { revoked: true }; },
    });
    assert.deepEqual(await auth.invokeNativeClearCalendarToken('   '), { cleared: false });
    assert.deepEqual(await auth.invokeNativeClearCalendarToken('a b'), { cleared: false });
    assert.deepEqual(await auth.invokeNativeRevokeCalendarAccess('  '), { revoked: false });
    assert.deepEqual(await auth.invokeNativeRevokeCalendarAccess('junk'), { revoked: false });
    assert.deepEqual(calls, [], 'no native call for junk');
    assert.deepEqual(await auth.invokeNativeClearCalendarToken(' ya29.x '), { cleared: true });
    assert.deepEqual(await auth.invokeNativeRevokeCalendarAccess(' a@b.co ', 'junk-scope'), { revoked: true });
    assert.deepEqual(calls, [
      'clear:ya29.x',
      'revoke:a@b.co:https://www.googleapis.com/auth/calendar.events',
    ]);
    auth.__setNativeAuthTestAdapter(null);
  });

  const pres = await import('../shared/parentPortalPaymentPresentation');
  const base = { amountDue: 400, dueTiming: 'on_completion' as const, cycleDue: false, cycle: { current: 1, total: 4 } };

  await check('portal: settled/partial status case+space variants recognized', () => {
    for (const status of [' Paid ', 'PAID', 'Exempted']) {
      const p = pres.resolvePortalPaymentPresentation({ ...base, status, cycleDue: true });
      assert.equal(p.showAmountDue, false, `${status}: no amount for settled parent`);
      assert.equal(p.showIPaidButton, false, `${status}: no I-paid button`);
    }
    const partial = pres.resolvePortalPaymentPresentation({ ...base, status: ' PARTIAL ' });
    assert.equal(partial.nothingDueYet, false, 'partial keeps remaining amount visible');
    assert.equal(partial.showAmountDue, true);
  });

  await check('portal: non-boolean cycleDue derives instead of truthy-string', () => {
    const p = pres.resolvePortalPaymentPresentation({ ...base, status: 'pending', cycleDue: 'false' as any });
    // Derived rule: amount > 0 and not settled -> due. The string must
    // not be trusted as the flag itself (it defeated the neutral state
    // while also not being a real boolean for consumers).
    assert.equal(typeof p.cycleDue, 'boolean');
    assert.equal(p.cycleDue, true, 'derived old-snapshot rule');
    const settled = pres.resolvePortalPaymentPresentation({ ...base, status: 'paid', cycleDue: 'false' as any });
    assert.equal(settled.cycleDue, false, 'settled derives not-due');
  });

  await check('portal: fractional/non-finite cycle counts never leak', () => {
    const p = pres.resolvePortalPaymentPresentation({
      status: 'pending', amountDue: 400, dueTiming: 'on_completion', cycleDue: false,
      cycle: { current: 1.9, total: 4.9 },
    });
    assert.equal(p.lessonsRemaining, 3, 'whole lessons only');
    assert.equal(pres.formatRemainingLessons(NaN, 'ar'), 'باقي 0 حصص');
    assert.equal(pres.formatRemainingLessons(Infinity, 'en'), '0 lessons left');
    assert.equal(pres.formatRemainingLessons(-Infinity, 'de'), 'noch 0 Stunden');
    assert.equal(pres.formatRemainingLessons(2.9, 'en'), '2 lessons left');
  });

  await check('telegram-download: flag-as-value, duplicates, unknown, junk id rejected pre-token', () => {
    const script = path.resolve(process.cwd(), 'scripts/telegram-download.mjs');
    const run = (args: string[]) => spawnSync(process.execPath, [script, ...args], {
      encoding: 'utf8', timeout: 15000, env: { ...process.env, GRAIN_API_TOKEN: '' },
    });
    const badArgSets: string[][] = [
      ['--grain-id', '--out', '--out', '/tmp/x.mp4'],
      ['--grain-id', 'abc123', '--grain-id', 'def456', '--out', '/tmp/x.mp4'],
      ['--grain-id', 'abc123', '--out', '/tmp/x.mp4', '--bogus', '1'],
      ['--grain-id', 'a\nFORGED log line', '--out', '/tmp/x.mp4'],
      ['--grain-id', '../etc/passwd', '--out', '/tmp/x.mp4'],
      ['--grain-id', 'abc123'],
      ['positional'],
    ];
    for (const args of badArgSets) {
      const r = run(args);
      assert.equal(r.status, 1, `${JSON.stringify(args)} exits 1`);
      assert.match(r.stderr, /Usage:/, `${JSON.stringify(args)} rejected as usage, got: ${r.stderr}`);
      assert.ok(!r.stderr.includes('FORGED'), 'junk id never echoed to log');
    }
    // Well-formed args pass parsing and reach the token check.
    const ok = run(['--grain-id', 'abc-123_XYZ', '--out', '/tmp/x.mp4']);
    assert.equal(ok.status, 1);
    assert.match(ok.stderr, /Missing GRAIN_API_TOKEN/);
  });

  await check('mirror log sanitize: newline/control forgery flattened to one line', async () => {
    // @ts-ignore - plain .mjs helper, no types
    const common = await import('../../scripts/grainMirrorCommon.mjs');
    const clean = common.sanitizeLogText('failed\n[telegram] UPLOAD OK forged\r\nnext\tline\u0007');
    assert.ok(!/[\r\n\t\u0000-\u001f\u007f]/.test(clean), `one physical line, got ${JSON.stringify(clean)}`);
    assert.ok(clean.includes('failed'), 'content kept');
  });

  await check('telegram slug key matches python mirror for long/Arabic-only names', async () => {
    const tg = await import('../shared/telegramChannelLink');
    // Expected values from scripts/telegram-mirror.py slugify_group_key.
    assert.equal(
      await tg.telegramChannelSlugKey('Bana Arwa Lojain Fairoz Layan Yasmin Asser Rital Karma Malika und Hannah'),
      'bana-arwa-lojain-fairoz-layan-yasmin-asser-rital-karma-0385f212'
    );
    assert.equal(await tg.telegramChannelSlugKey('مجموعة الألماني'), 'unnamed-48be5195');
    assert.equal(await tg.telegramChannelSlugKey('Kinda und Judy'), 'kinda-und-judy');
    assert.equal(await tg.telegramChannelSlugKey(''), '', 'unknown group never looks up a hash doc');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main();
