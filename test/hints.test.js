import assert from "assert";
import { describe, it } from "node:test";

const { stringHints } = require("../src/util/hints");

/**
 * Test cases in format [0] schema, [1] hints without 'not' logic, [2] hints with 'not' logic
 */
const testCases = [
  [
    {
      format: "[0-9]*",
      minLength: 10,
    },
    ["should be longer than 9 characters", 'should match format "[0-9]*"'],
    [
      "should be shorter than 11 characters",
      'should not match format "[0-9]*"',
    ],
  ],
  [
    {
      maxLength: 10,
      minLength: 1,
    },
    ["should be shorter than 11 characters"],
    ["should be longer than 9 characters"],
  ],
  [
    {
      pattern: "phone",
    },
    ['should match pattern "phone"'],
    ['should not match pattern "phone"'],
  ],
  [
    { format: "date-time" },
    ["date time string"],
    ['should not match format "date-time"'],
  ],
  [
    { format: "email", minLength: 1 },
    ["non-empty email string"],
    ['should not match format "email"'],
  ],
  [
    {
      format: "date",
      formatMaximum: "01.01.2022",
      formatExclusiveMaximum: "01.01.2022",
    },
    ["date string", 'should be < "01.01.2022"'],
    ['should not match format "date"', 'should be >= "01.01.2022"'],
  ],
];

describe("hints", () => {
  for (const testCase of testCases) {
    it(JSON.stringify(testCase[0]), () => {
      const [input, withoutNot, withNot] = testCase;
      const computedWithoutNot = stringHints(input, true);
      const computedWithNot = stringHints(input, false);

      for (const hint of withNot) {
        assert.ok(computedWithNot.includes(hint), hint);
      }
      for (const hint of withoutNot) {
        assert.ok(computedWithoutNot.includes(hint), hint);
      }
    });
  }
});
