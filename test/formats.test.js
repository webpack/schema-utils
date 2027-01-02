import assert from "assert";
import { describe, it } from "node:test";
import { validate } from "../src";
import { comparators, withComparators } from "../src/util/formats";

import { getCheck } from "./helpers/precompiled";

const runtime = require("../src/runtime");

/**
 * @param {number | undefined} result result of a comparator
 * @returns {-1 | 0 | 1 | undefined} sign of the result
 */
function sign(result) {
  return typeof result === "number"
    ? /** @type {-1 | 0 | 1} */ (Math.sign(result))
    : result;
}

describe("formats", () => {
  describe("comparators", () => {
    for (const [format, a, b, expected] of [
      // The Unix epoch is a valid timestamp
      ["date-time", "1970-01-01T00:00:00Z", "1970-01-01T00:00:00Z", 0],
      ["date-time", "1970-01-02T00:00:00Z", "1970-01-01T00:00:00Z", 1],
      ["date-time", "1969-12-31T23:59:59Z", "1970-01-01T00:00:00Z", -1],
      // Fractions of a second are compared digit by digit, beyond milliseconds
      [
        "date-time",
        "1969-12-31T23:59:59.9991Z",
        "1969-12-31T23:59:59.9999Z",
        -1,
      ],
      ["date-time", "2016-02-06T12:00:00.5Z", "2016-02-06T12:00:00.50Z", 0],
      ["date-time", "2016-02-06T12:00:00Z", "2016-02-06T12:00:00.000Z", 0],
      ["date-time", "2016-02-06T12:00:00.0001Z", "2016-02-06T12:00:00Z", 1],
      // Time zones
      ["date-time", "2016-02-06T14:00:00+02:00", "2016-02-06T12:00:00Z", 0],
      ["date-time", "2016-02-06T11:30:00-01:00", "2016-02-06T12:00:00Z", 1],
      ["date-time", "2016-02-06t12:00:00z", "2016-02-06T12:00:00Z", 0],
      ["date-time", "2016-02-06T14:00:00+02", "2016-02-06T12:00:00Z", 0],
      // Years before 100 are not mapped to the 1900s
      ["date-time", "0099-01-01T00:00:00Z", "1999-01-01T00:00:00Z", -1],
      ["iso-date-time", "2016-02-06 12:00:00", "2016-02-06T12:00:00", 0],
      ["iso-date-time", "2016-02-07T00:00:00", "2016-02-06T23:59:59.999", 1],
      ["iso-date-time", "1970-01-01T00:00:00.00001", "1970-01-01T00:00:00", 1],
      ["time", "12:00:00.1Z", "12:00:00.10Z", 0],
      ["time", "12:00:00.0001Z", "12:00:00Z", 1],
      ["time", "14:00:00+02:00", "12:00:00Z", 0],
      // A leap second comes after the second 59 and before the next minute
      ["date-time", "1990-12-31T23:59:60Z", "1991-01-01T00:00:00Z", -1],
      ["date-time", "1990-12-31T23:59:60Z", "1990-12-31T23:59:59.999Z", 1],
      ["date-time", "1990-12-31T23:59:60.5Z", "1990-12-31T23:59:60.25Z", 1],
      ["date-time", "1990-12-31T15:59:60-08:00", "1990-12-31T23:59:60Z", 0],
      ["time", "23:59:60Z", "23:59:59Z", 1],
      // A leap day
      ["date-time", "2024-02-29T00:00:00Z", "2024-03-01T00:00:00Z", -1],
      ["date-time", "2000-02-29T00:00:00Z", "2000-03-01T00:00:00Z", -1],
      // `iso-time` compares the digits as written
      ["iso-time", "09:00:00.1Z", "09:00:00.10Z", 0],
      ["iso-time", "09:00:00.09Z", "09:00:00.10Z", -1],
      ["iso-time", "09:00:00.100", "09:00:00.1", 0],
      ["iso-time", "09:00:01", "09:00:00.999", 1],
      ["iso-time", "09:00:00+02:00", "09:00:00", 0],
      // A leap second in the last minute of the day in UTC, also for `iso-time`
      ["iso-time", "15:59:60-08:00", "15:59:59-08:00", 1],
      ["iso-time", "23:59:60", "23:59:59", 1],
      ["date-time", "1991-01-01T00:00:60+00:01", "1990-12-31T23:59:60Z", 0],
      ["iso-date-time", "1990-12-31T23:59:60", "1991-01-01T00:00:00", -1],
      // A long fraction of a second is compared in linear time
      ["time", `12:00:00.${"0".repeat(100000)}1Z`, "12:00:00Z", 1],
    ]) {
      it(`${format} should compare ${a} with ${b}`, () => {
        assert.strictEqual(sign(comparators[format](a, b)), expected);
        assert.strictEqual(
          sign(comparators[format](b, a)),
          expected === 0 ? 0 : -expected,
        );
      });
    }

    for (const [format, a, b] of [
      ["date-time", "2016-02-06T12:00:00Z", 0],
      ["date-time", "2016-02-06T12:00:00Z", 5],
      ["iso-date-time", "2016-02-06T12:00:00", 5],
      ["iso-date-time", "2016-02-06T12:00:00", null],
      ["date-time", "2016-02-06T12:00:00Z", "not a date-time"],
      ["date-time", "2016-02-06", "2016-02-06T12:00:00Z"],
      ["date-time", "2016-2-6T12:00:00Z", "2016-02-06T12:00:00Z"],
      ["date-time", "2016-02-06T12:00Z", "2016-02-06T12:00:00Z"],
      ["time", "12:00:00Z", "noon"],
      // Without the time zone that `time` and `date-time` require
      ["time", "12:00:00Z", "12:00:00"],
      ["date-time", "2024-01-01T11:00:00Z", "2024-01-01T12:00:00"],
      // A second `60` outside the last minute of the day in UTC
      ["time", "12:00:00Z", "12:00:60Z"],
      ["time", "12:00:00Z", "23:59:60+01:00"],
      ["iso-time", "12:00:00", "12:00:60"],
      ["date-time", "2016-02-06T12:00:00Z", "2016-02-06T12:00:60Z"],
      // Out of range
      ["time", "12:00:00Z", "25:00:00Z"],
      ["time", "12:00:00Z", "12:60:00Z"],
      ["time", "12:00:00Z", "12:00:61Z"],
      ["time", "12:00:00Z", "12:00:00+24:00"],
      ["time", "12:00:00Z", "12:00:00+02:60"],
      ["date-time", "2024-12-31T00:00:00Z", "2024-13-01T00:00:00Z"],
      ["date-time", "2024-12-31T00:00:00Z", "2024-00-01T00:00:00Z"],
      ["date-time", "2024-12-31T00:00:00Z", "2024-04-31T00:00:00Z"],
      ["date-time", "2024-12-31T00:00:00Z", "2023-02-29T00:00:00Z"],
      ["date-time", "2024-12-31T00:00:00Z", "1900-02-29T00:00:00Z"],
      ["date-time", "2024-12-31T00:00:00Z", "2024-12-00T00:00:00Z"],
      ["iso-time", "09:00:00", {}],
    ]) {
      it(`${format} should not compare ${JSON.stringify(a)} with ${JSON.stringify(b)}`, () => {
        assert.strictEqual(comparators[format](a, b), undefined);
        assert.strictEqual(comparators[format](b, a), undefined);
      });
    }

    it("should keep the other formats and the validation of the formats", () => {
      const { fullFormats } = require("ajv-formats/dist/formats");

      const formats = withComparators(fullFormats);

      assert.deepStrictEqual(Object.keys(formats), Object.keys(fullFormats));
      assert.strictEqual(formats.date, fullFormats.date);
      assert.strictEqual(
        formats["date-time"].validate,
        fullFormats["date-time"].validate,
      );
      assert.strictEqual(
        formats["date-time"].compare,
        comparators["date-time"],
      );
    });

    it("should use the exact comparators in the runtime of a precompiled check", () => {
      assert.strictEqual(
        runtime.formats["iso-time"].compare,
        comparators["iso-time"],
      );
      // Created once
      const { formats } = runtime;

      assert.strictEqual(runtime.formats, formats);
    });
  });

  describe("limits", () => {
    /**
     * @param {string} format format
     * @param {Record<string, string | number | boolean>} limits limit keywords
     * @returns {import("../src/validate").Schema} schema
     */
    function getSchema(format, limits) {
      return {
        type: "object",
        properties: { value: { type: "string", format, ...limits } },
      };
    }

    const cases = [
      // The Unix epoch
      [
        "date-time",
        { formatMaximum: "1970-01-01T00:00:00Z", formatExclusiveMaximum: true },
        [
          ["1969-12-31T23:59:59Z", true],
          ["1970-01-01T00:00:00Z", false],
          ["1970-01-02T00:00:00Z", false],
        ],
      ],
      [
        "date-time",
        { formatMinimum: "1970-01-01T00:00:00Z" },
        [
          ["1969-12-31T23:59:59Z", false],
          ["1970-01-01T00:00:00Z", true],
        ],
      ],
      // Fractions of a second beyond milliseconds
      [
        "date-time",
        {
          formatMaximum: "1969-12-31T23:59:59.9999Z",
          formatExclusiveMaximum: true,
        },
        [
          ["1969-12-31T23:59:59.9991Z", true],
          ["1969-12-31T23:59:59.9999Z", false],
        ],
      ],
      // Equal fractions of a second written with different digits
      [
        "iso-time",
        { formatMaximum: "09:00:00.10Z", formatExclusiveMaximum: true },
        [
          ["09:00:00.09Z", true],
          ["09:00:00.1Z", false],
          ["09:00:00.10Z", false],
        ],
      ],
      [
        "iso-time",
        { formatMaximum: "09:00:00.10Z" },
        [
          ["09:00:00.100Z", true],
          ["09:00:00.1001Z", false],
        ],
      ],
      // A leap second before an exclusive maximum at the next midnight
      [
        "date-time",
        {
          formatMaximum: "1991-01-01T00:00:00Z",
          formatExclusiveMaximum: true,
        },
        [
          ["1990-12-31T23:59:60Z", true],
          ["1991-01-01T00:00:00Z", false],
        ],
      ],
      // A limit that is not a valid date-time or time is not compared
      [
        "date-time",
        { formatMinimum: "2024-13-01T00:00:00Z" },
        [["2024-12-31T00:00:00Z", true]],
      ],
      ["time", { formatMinimum: "25:00:00Z" }, [["12:00:00Z", true]]],
      ["time", { formatMinimum: "12:00:60Z" }, [["12:00:30Z", true]]],
      [
        "date-time",
        { formatMinimum: "2024-01-01T12:00:00" },
        [["2024-01-01T11:00:00Z", true]],
      ],
      // A limit that is not a string is not compared, and does not throw
      ["iso-date-time", { formatMaximum: 5 }, [["2016-02-06T12:00:00", true]]],
    ];

    for (const [format, limits, values] of cases) {
      describe(`${format} with ${JSON.stringify(limits)}`, () => {
        const schema = getSchema(format, limits);

        for (const [value, valid] of values) {
          it(`should validate ${JSON.stringify(value)} as ${valid}`, async () => {
            let error;

            try {
              validate(schema, { value }, { name: "Test" });
            } catch (err) {
              error = err;
            }

            if (valid) {
              assert.strictEqual(error, undefined);
            } else {
              assert.notStrictEqual(error, undefined);
              assert.strictEqual(error.name, "ValidationError");
            }

            const check = await getCheck(schema);

            assert.strictEqual(check({ value }), valid);
          });
        }
      });
    }
  });
});
