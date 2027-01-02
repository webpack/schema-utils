import assert from "assert";
import { describe, it } from "node:test";
import { validate } from "../src";

/**
 * @param {object} schema schema
 * @param {object} options options
 * @returns {import("../src/validate").SchemaUtilErrorObject[]} reported errors
 */
function getErrors(schema, options) {
  try {
    validate(schema, options);
  } catch (error) {
    if (error.name !== "ValidationError") {
      throw error;
    }

    return error.errors;
  }

  throw new Error("Validation didn't fail");
}

/**
 * @param {object} schema schema
 * @param {object} options options
 * @returns {string} error message
 */
function getMessage(schema, options) {
  try {
    validate(schema, options);
  } catch (error) {
    if (error.name !== "ValidationError") {
      throw error;
    }

    return error.message;
  }

  throw new Error("Validation didn't fail");
}

describe("filter errors", () => {
  it("should not nest errors of a property inside errors of a sibling property with a shorter name", () => {
    const schema = {
      type: "object",
      properties: {
        foobar: { type: "string" },
        foo: { type: "string" },
      },
    };

    const message = getMessage(schema, { foobar: 1, foo: 1 });

    assert.ok(
      message.includes("configuration.foobar should be a string."),
      message,
    );
    assert.ok(
      message.includes("configuration.foo should be a string."),
      message,
    );
  });

  it("should not nest errors of a nested property inside errors of an unrelated property", () => {
    const schema = {
      type: "object",
      properties: {
        a: { type: "object", properties: { b: { type: "string" } } },
        b: { type: "array", items: { type: "string" } },
      },
    };

    const message = getMessage(schema, { a: { b: 1 }, b: 1 });

    assert.ok(
      message.includes("configuration.a.b should be a string."),
      message,
    );
    assert.ok(message.includes("configuration.b should be an array"), message);
  });

  it("should nest errors of nested properties inside errors of their parent", () => {
    const schema = {
      type: "object",
      properties: {
        a: {
          anyOf: [
            { type: "object", properties: { b: { type: "string" } } },
            { type: "string" },
          ],
        },
      },
    };

    const errors = getErrors(schema, { a: { b: 1 } });

    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].keyword, "anyOf");
    assert.strictEqual(errors[0].instancePath, "/a");
    assert.ok(
      errors[0].children.map((error) => error.instancePath).includes("/a/b"),
    );
  });

  it("should nest sibling errors reported for the same instance path", () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: { a: { type: "string" } },
    };

    const options = {};

    for (let i = 0; i < 10; i++) {
      options[`unknown${i}`] = 1;
    }

    const errors = getErrors(schema, options);

    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].children.length, 9);
    assert.strictEqual(
      errors[0].children.every(
        (error) => typeof error.children === "undefined",
      ),
      true,
    );
  });

  // Errors are collected by scanning them directly below a threshold and through an instance path
  // index above it, both have to nest them the same way
  for (const length of [3, 40]) {
    it(`should nest the same way for ${length} errors`, () => {
      const properties = { nested: { type: "object", properties: {} } };

      for (let i = 0; i < length; i++) {
        properties.nested.properties[`p${i}`] = { type: "string" };
      }

      const schema = { type: "object", properties };
      const options = { nested: {} };

      for (let i = 0; i < length; i++) {
        options.nested[`p${i}`] = 1;
      }

      const errors = getErrors(schema, options);

      assert.strictEqual(errors.length, length);
      assert.strictEqual(
        errors.every((error) => typeof error.children === "undefined"),
        true,
      );
      assert.deepStrictEqual(
        errors.map((error) => error.instancePath),
        Array.from({ length }, (_, i) => `/nested/p${i}`),
      );
    });
  }

  // `groupChildrenByFirstChild` puts the errors of an inner `anyOf` under it
  it("should group the children of a nested `anyOf`", () => {
    const schema = {
      type: "object",
      properties: {
        a: {
          anyOf: [
            { anyOf: [{ type: "string" }, { type: "number" }] },
            { type: "boolean" },
          ],
        },
      },
    };

    const message = getMessage(schema, { a: {} });

    assert.ok(
      message.includes("configuration.a should be one of these:"),
      message,
    );
    assert.ok(message.includes("string | number | boolean"), message);
    // the inner `anyOf` and its own branches, not a flat list of every branch
    assert.ok(
      message.includes(
        "configuration.a should be one of these:\n   string | number",
      ),
      message,
    );
  });

  // Enough errors to use the instance path index, with an error that arrives after the errors
  // nested inside it and so collects a whole subtree at once
  it("should nest a subtree of errors under a later error covering it", () => {
    const length = 30;
    const properties = {};

    for (let i = 0; i < length; i++) {
      properties[`p${i}`] = { type: "string" };
    }

    const schema = {
      type: "object",
      properties: {
        a: { anyOf: [{ type: "object", properties }, { type: "string" }] },
      },
    };

    const options = { a: {} };

    for (let i = 0; i < length; i++) {
      options.a[`p${i}`] = 1;
    }

    const errors = getErrors(schema, options);

    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].keyword, "anyOf");
    assert.strictEqual(errors[0].instancePath, "/a");

    const children = errors[0].children.map((error) => error.instancePath);

    // every nested error, in the order it was reported, plus the error for the second branch
    assert.deepStrictEqual(children, [
      ...Array.from({ length }, (_, i) => `/a/p${i}`),
      "/a",
    ]);
  });

  // `filterErrors` used to be quadratic in the amount of reported errors, so a large invalid
  // configuration was enough to lock up the process for minutes
  it("should filter a large amount of sibling errors in a reasonable time", () => {
    const schema = {
      type: "object",
      additionalProperties: false,
      properties: { a: { type: "string" } },
    };

    const options = {};

    for (let i = 0; i < 40000; i++) {
      options[`unknown${i}`] = 1;
    }

    const start = process.hrtime.bigint();
    const errors = getErrors(schema, options);
    const elapsed = Number(process.hrtime.bigint() - start) / 1e6;

    assert.strictEqual(errors.length, 1);
    assert.strictEqual(errors[0].children.length, 39999);
    assert.ok(elapsed < 5000);
  });

  // The errors of each entry used to be spread into the result with `push(...errors)`, which
  // overflows the call stack for a large amount of errors
  it("should report a large amount of errors for an array of options", () => {
    const schema = {
      type: "object",
      properties: {
        list: { type: "array", items: { type: "string" } },
      },
    };

    const options = [{ list: Array.from({ length: 200000 }, () => 1) }];

    const errors = getErrors(schema, options);

    assert.strictEqual(errors.length, 200000);
    assert.strictEqual(errors[0].instancePath, "[0]/list/0");
  });

  it("should filter a large amount of errors with distinct instance paths in a reasonable time", () => {
    const schema = {
      type: "object",
      properties: {
        list: {
          type: "array",
          items: { anyOf: [{ type: "string" }, { type: "boolean" }] },
        },
      },
    };

    const options = { list: Array.from({ length: 40000 }, () => 1) };

    const start = process.hrtime.bigint();
    const errors = getErrors(schema, options);
    const elapsed = Number(process.hrtime.bigint() - start) / 1e6;

    assert.strictEqual(errors.length, 40000);
    assert.ok(elapsed < 5000);
  });
});
