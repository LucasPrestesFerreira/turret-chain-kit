// Tiny test harness that runs in the browser (the project has no build step).

const tests = [];

export function test(name, fn) {
  tests.push({ name, fn });
}

export function assert(condition, message = 'assertion failed') {
  if (!condition) throw new Error(message);
}

export function near(actual, expected, tolerance, message = '') {
  if (!(Math.abs(actual - expected) <= tolerance)) {
    throw new Error(`${message} esperado ${expected} ± ${tolerance}, veio ${actual}`);
  }
}

/** Runs the tests whose name contains `only` (all of them if empty). */
export async function run(log, only = '') {
  let passed = 0;
  const failures = [];
  for (const t of tests.filter((x) => x.name.includes(only))) {
    // let the page draw the log between tests (some tests are long loops)
    await new Promise((resolve) => setTimeout(resolve, 0));
    try {
      await t.fn();
      passed++;
      log(`ok   ${t.name}`);
    } catch (err) {
      failures.push({ name: t.name, error: err.message });
      log(`FAIL ${t.name}\n     ${err.message}`);
    }
  }
  return { passed, failed: failures.length, failures };
}
