/**
 * Course Learn page tests (Phase 1: Herr Abdul-rahman course in the portal).
 *
 * Pure-function + fetch tests (node:assert, tsx):
 * - CL-L1..L2: extractParentPortalLearnLesson — the ?lesson= deep link.
 * - CL-I1..I4: fetchCourseIdentity — POST /api/parent/course-identity
 *   (success, uniform 404, non-404 failure, retry-after-failure).
 * The identity fetch runs through the portal's bounded fetch helper, so
 * the tests mock the global fetch it calls underneath.
 *
 * Run: tsx src/tests/courseLearnPage.test.ts
 */
import assert from 'node:assert/strict';
import { extractParentPortalLearnLesson } from '../shared/parentPortalToken';
import {
  CourseIdentityError,
  fetchCourseIdentity
} from '../pages/CourseLearnPage';

const TOKEN = 'AbCdEfGhJjKm'; // 12 chars, valid portal-token alphabet

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): void | Promise<void> {
  const r = fn();
  if (r && typeof (r as Promise<void>).then === 'function') {
    return (r as Promise<void>).then(() => {
      passed += 1;
      console.log(`  ✓ ${name}`);
    });
  }
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// --- 1. Lesson deep-link extraction ----------------------------------------
check('CL-L1: lesson id is extracted from the hash query only when it is l<digits>', () => {
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=l351`),
    'l351'
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=l7&foo=1`),
    'l7'
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?foo=1&lesson=l12`),
    'l12'
  );
  // No query → no lesson.
  assert.equal(extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn`), null);
  assert.equal(extractParentPortalLearnLesson('', `#/parent/${TOKEN}`), null);
  // Phase 1: only lesson ids (l<digits>). Check/set/grammar ids are out
  // of scope for the link and must not deep-link.
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=k7`),
    null
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=s301`),
    null
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=g12`),
    null
  );
  // Malformed ids never deep-link.
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=l351x`),
    null
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=351`),
    null
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=`),
    null
  );
  assert.equal(
    extractParentPortalLearnLesson('', `#/parent/${TOKEN}/learn?lesson=l`),
    null
  );
});

check('CL-L2: a pathname query is the fallback when the hash has none', () => {
  assert.equal(
    extractParentPortalLearnLesson(`/parent/${TOKEN}/learn?lesson=l99`, ''),
    'l99'
  );
  assert.equal(
    extractParentPortalLearnLesson(`/parent/${TOKEN}/learn?lesson=k3`, ''),
    null
  );
});

// --- 2. Identity fetch ------------------------------------------------------
// Mock the global fetch the portal's API helper calls. Each mock response
// is a minimal Response-shaped object (status/ok/json + body:null so the
// helper's timeout clears immediately). The helper wraps ALL body readers
// (text/json/arrayBuffer/blob/formData) up front, so every mock must carry
// all five methods or the wrap throws before the test body runs.
type MockResponse = {
  status: number;
  ok: boolean;
  body: null;
  json: () => Promise<unknown>;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
  blob: () => Promise<Blob>;
  formData: () => Promise<FormData>;
};

const mockBodyReaders = () => ({
  text: async () => '',
  arrayBuffer: async () => new ArrayBuffer(0),
  blob: async () => new Blob(),
  formData: async () => new FormData()
});

function mockFetchOnce(responder: (url: string, init: any) => MockResponse | Promise<MockResponse>) {
  const calls: { url: string; init: any }[] = [];
  const prev = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string, init: any) => {
    calls.push({ url, init });
    return responder(url, init);
  };
  return {
    calls,
    restore: () => {
      (globalThis as any).fetch = prev;
    }
  };
}

const okIdentity = (overrides: Record<string, unknown> = {}): MockResponse => ({
  status: 200,
  ok: true,
  body: null,
  ...mockBodyReaders(),
  json: async () => ({
    studentId: 'stu_learn_1',
    studentName: 'Judy Test',
    grade: 'Grade 5',
    level: 'A1',
    ...overrides
  })
});

async function runIdentityChecks(): Promise<void> {
  await check('CL-I1: success posts {token, studentId} and returns the identity', async () => {
    const m = mockFetchOnce(() => okIdentity());
    try {
      const id = await fetchCourseIdentity(TOKEN, 'stu_learn_1');
      assert.equal(id.studentId, 'stu_learn_1');
      assert.equal(id.studentName, 'Judy Test');
      assert.equal(id.grade, 'Grade 5');
      assert.equal(id.level, 'A1');
      assert.equal(m.calls.length, 1);
      assert.ok(
        String(m.calls[0].url).endsWith('/api/parent/course-identity'),
        `posts to course-identity, got ${m.calls[0].url}`
      );
      const body = JSON.parse(String(m.calls[0].init.body));
      assert.deepEqual(body, { token: TOKEN, studentId: 'stu_learn_1' });
    } finally {
      m.restore();
    }
  });

  await check('CL-I2: single-student token posts {token} with no studentId', async () => {
    const m = mockFetchOnce(() => okIdentity());
    try {
      await fetchCourseIdentity(TOKEN, null);
      const body = JSON.parse(String(m.calls[0].init.body));
      assert.deepEqual(body, { token: TOKEN });
    } finally {
      m.restore();
    }
  });

  await check('CL-I3: 404 throws a CourseIdentityError with status 404 (link not found)', async () => {
    const m = mockFetchOnce(() => ({
      status: 404,
      ok: false,
      body: null,
      ...mockBodyReaders(),
      json: async () => ({ error: 'not_found' })
    }));
    try {
      await assert.rejects(
        fetchCourseIdentity(TOKEN, null),
        (err: unknown) =>
          err instanceof CourseIdentityError && err.status === 404
      );
    } finally {
      m.restore();
    }
  });

  await check('CL-I4: a non-404 failure throws with its status (no identity)', async () => {
    const m = mockFetchOnce(() => ({
      status: 500,
      ok: false,
      body: null,
      ...mockBodyReaders(),
      json: async () => ({ error: 'boom' })
    }));
    try {
      await assert.rejects(
        fetchCourseIdentity(TOKEN, null),
        (err: unknown) =>
          err instanceof CourseIdentityError && err.status === 500
      );
    } finally {
      m.restore();
    }
  });

  await check('CL-I5: retry-after-failure — a failed call does not poison the next one', async () => {
    let n = 0;
    const m = mockFetchOnce(() => {
      n += 1;
      if (n === 1) {
        return {
          status: 429,
          ok: false,
          body: null,
          ...mockBodyReaders(),
          json: async () => ({ error: 'too_many' })
        };
      }
      return okIdentity();
    });
    try {
      await assert.rejects(fetchCourseIdentity(TOKEN, null));
      // The retry button re-runs the same fetch — the second attempt
      // succeeds and returns the identity.
      const id = await fetchCourseIdentity(TOKEN, null);
      assert.equal(id.studentId, 'stu_learn_1');
      assert.equal(n, 2);
    } finally {
      m.restore();
    }
  });

  await check('CL-I6: a malformed identity body throws instead of mounting a guest', async () => {
    const m = mockFetchOnce(() => ({
      status: 200,
      ok: true,
      body: null,
      ...mockBodyReaders(),
      json: async () => ({ studentName: 'No Id Here' })
    }));
    try {
      await assert.rejects(
        fetchCourseIdentity(TOKEN, null),
        (err: unknown) => err instanceof CourseIdentityError
      );
    } finally {
      m.restore();
    }
  });
}

await runIdentityChecks();

console.log(`\n${passed} passed`);
