// Runs the tests, which are written for `node:test`, under Jest on the versions of Node.js without a
// usable `node:test` (mapped in `jest.config.js`). Only what the tests use is provided.
//
// Snapshots are read from the files of `node:test`, so there is a single set of them. They can only
// be updated with `npm run test:update-snapshots`.

const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

// Node.js 10 has neither of them
if (!assert.match) {
  assert.match = (value, regexp) =>
    assert.ok(regexp.test(value), `${value} does not match ${regexp}`);
  assert.doesNotMatch = (value, regexp) =>
    assert.ok(!regexp.test(value), `${value} matches ${regexp}`);
}

/** @type {string[]} */
const suiteNames = [];

/** @type {Record<string, string> | undefined} */
let snapshots;

/** @type {Map<string, number>} */
const snapshotCounts = new Map();

/**
 * @returns {Record<string, string>} snapshots of the running test file
 */
function readSnapshots() {
  if (!snapshots) {
    snapshots = {};
    // A snapshot file is a CommonJS module assigning to `exports`
    vm.runInNewContext(
      fs.readFileSync(`${global.expect.getState().testPath}.snapshot`, "utf8"),
      { exports: snapshots },
    );
  }

  return snapshots;
}

/**
 * Has the keys and the format of the `node:test` snapshots, with the serializer `register.js` sets.
 * @param {string} fullName full name of the test
 * @param {string} value value to compare with the snapshot
 * @returns {void}
 */
function assertSnapshot(fullName, value) {
  const count = (snapshotCounts.get(fullName) || 0) + 1;

  snapshotCounts.set(fullName, count);

  const key = `${fullName} ${count}`;
  const expected = readSnapshots()[key];

  assert.notStrictEqual(expected, undefined, `Missing snapshot "${key}"`);
  assert.strictEqual(`\n${value}\n`, expected);
}

/**
 * @param {(...args: unknown[]) => unknown} implementation called by the mock
 * @returns {(...args: unknown[]) => unknown} mock function
 */
function createMock(implementation) {
  /** @type {{ arguments: unknown[] }[]} */
  const calls = [];

  /**
   * @param {...unknown} args arguments of the call
   * @returns {unknown} result of the implementation
   */
  function mockFunction(...args) {
    // As in `node:test`, a call is recorded once it has returned or thrown
    try {
      return implementation.apply(this, args);
    } finally {
      calls.push({ arguments: args });
    }
  }

  mockFunction.mock = { calls, callCount: () => calls.length };

  return mockFunction;
}

const mock = {
  fn: createMock,
  method: (object, name) => {
    const original = object[name];
    const mockFunction = createMock(original);

    mockFunction.mock.restore = () => {
      object[name] = original;
    };
    object[name] = mockFunction;

    return mockFunction;
  },
};

/**
 * @param {(name: string, fn: () => void) => void} jestDescribe `describe` or `describe.skip` of Jest
 * @returns {(name: string, fn: () => void) => void} the same for `node:test`
 */
const createDescribe = (jestDescribe) => (name, fn) => {
  jestDescribe(name, () => {
    suiteNames.push(name);

    try {
      fn();
    } finally {
      suiteNames.pop();
    }
  });
};

const describe = createDescribe(global.describe);

describe.skip = createDescribe(global.describe.skip);

/**
 * @param {string} name test name
 * @param {(t: object, done?: (err?: Error) => void) => void | Promise<void>} fn test body
 * @returns {void}
 */
function it(name, fn) {
  const fullName = [...suiteNames, name].join(" > ");
  const context = {
    mock,
    assert: {
      ...assert,
      snapshot: (value) => assertSnapshot(fullName, value),
    },
  };

  // Jest takes a function with a parameter as callback-style, `node:test` one with two parameters
  global.it(
    name,
    fn.length > 1 ? (done) => fn(context, done) : () => fn(context),
  );
}

module.exports = {
  afterEach: global.afterEach,
  beforeEach: global.beforeEach,
  describe,
  it,
};
