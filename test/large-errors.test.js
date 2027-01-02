import assert from "assert";
import { describe, it } from "node:test";
import { validate } from "../src";

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

/**
 * @param {object} schema schema
 * @param {object} options options
 * @returns {Error & { errors: EXPECTED_ANY[] }} thrown error
 */
function getError(schema, options) {
  try {
    validate(schema, options);
  } catch (error) {
    if (error.name !== "ValidationError") {
      throw error;
    }

    return error;
  }

  throw new Error("Validation didn't fail");
}

/**
 * @param {number} length length
 * @returns {Record<string, number>} object with unknown properties
 */
function unknownProperties(length) {
  /** @type {Record<string, number>} */
  const options = {};

  for (let i = 0; i < length; i++) {
    options[`unknown${i}`] = 1;
  }

  return options;
}

describe("large amount of errors", () => {
  it("should list at most 100 errors and count the rest", () => {
    const schema = {
      type: "object",
      properties: { list: { type: "array", items: { type: "string" } } },
    };

    const { message, errors } = getError(schema, {
      list: Array.from({ length: 5000 }, () => 1),
    });
    const listed = message.split("\n").filter((line) => line.startsWith(" - "));

    assert.strictEqual(errors.length, 5000);
    assert.strictEqual(listed.length, 101);
    assert.strictEqual(
      listed[0],
      " - configuration.list[0] should be a string.",
    );
    assert.strictEqual(listed[100], " - and 4900 more errors");
  });

  it("should list at most 100 errors of a `anyOf` and count the rest", () => {
    const schema = {
      type: "object",
      properties: {
        a: {
          anyOf: [
            {
              type: "object",
              additionalProperties: false,
              properties: { x: { type: "string" } },
            },
            { type: "string" },
          ],
        },
      },
    };

    const { message } = getError(schema, { a: unknownProperties(5000) });
    const listed = message.split("\n").filter((line) => line.includes(" * "));

    assert.strictEqual(listed.length, 101);
    assert.ok(listed[100].includes("* and 4900 more errors"));
  });

  it("should not list a count when nothing was left out", () => {
    const schema = {
      type: "object",
      properties: { list: { type: "array", items: { type: "string" } } },
    };

    const { message } = getError(schema, { list: [1, 2, 3] });

    assert.ok(!message.includes("more error"), message);
    assert.strictEqual(
      message.split("\n").filter((line) => line.startsWith(" - ")).length,
      3,
    );
  });

  it("should use the singular form for a single left out error", () => {
    const schema = {
      type: "object",
      properties: { list: { type: "array", items: { type: "string" } } },
    };

    const { message } = getError(schema, {
      list: Array.from({ length: 101 }, () => 1),
    });

    assert.ok(message.includes(" - and 1 more error"), message);
    assert.ok(!message.includes("more errors"), message);
  });

  it("should keep the message small for a huge amount of errors", () => {
    const schema = {
      type: "object",
      properties: { list: { type: "array", items: { type: "string" } } },
    };

    const { message, errors } = getError(schema, {
      list: Array.from({ length: 200000 }, () => 1),
    });

    assert.strictEqual(errors.length, 200000);
    assert.ok(message.length < 100 * 1024);
  });
});
