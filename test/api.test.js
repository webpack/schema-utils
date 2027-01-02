import assert from "assert";
import { describe, it } from "node:test";
import {
  ValidationError,
  disableValidation,
  enableValidation,
  needValidate,
  validate,
} from "../src/index";

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

import schemaTitleBrone from "./fixtures/schema-title-broken.json";
import schemaTitle from "./fixtures/schema-title.json";
import schema from "./fixtures/schema.json";

import { isolateModules } from "./helpers/modules";

/* eslint-disable node-test/no-process-env-mutation -- the variable is what is tested */

describe("api", () => {
  /**
   * Loads a fresh copy of `schema-utils`, as if the process had been started with
   * `process.env.SKIP_VALIDATION` set to `value` - the variable is read when the module is loaded.
   * @param {string | undefined} value value of `process.env.SKIP_VALIDATION`
   * @param {(api: EXPECTED_ANY) => void} fn receives the freshly loaded module
   * @returns {void}
   */
  function withSkipValidation(value, fn) {
    const oldValue = process.env.SKIP_VALIDATION;
    const set = (newValue) => {
      if (typeof newValue === "undefined") {
        delete process.env.SKIP_VALIDATION;
      } else {
        process.env.SKIP_VALIDATION = newValue;
      }
    };

    set(value);

    try {
      isolateModules(() => {
        fn(require("../src/index"));
      });
    } finally {
      set(oldValue);
      // the state is shared with the already loaded copy, reload so it matches the environment again
      isolateModules(() => {
        require("../src/index");
      });
    }
  }

  it("should export validate and ValidateError", () => {
    assert.strictEqual(typeof validate, "function");
    assert.strictEqual(typeof ValidationError, "function");
  });

  it("should work", () => {
    let errored;

    try {
      validate(schema, { minimumWithTypeNumber: 5 });
    } catch (err) {
      errored = err;
    }

    assert.strictEqual(errored, undefined);
  });

  it("should work when options will be changed", () => {
    const options = { minimumWithTypeNumber: 5 };

    validate(schema, options);

    options.minimumWithTypeNumber = 1;

    assert.throws(() => validate(schema, options), { name: "ValidationError" });

    options.minimumWithTypeNumber = 120;

    validate(schema, options);
  });

  it("should get configuration from schema", (t) => {
    t.assert.throws(
      () => validate(schemaTitle, { foo: "bar" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should prefer configuration over "title"', (t) => {
    t.assert.throws(
      () =>
        validate(
          schemaTitle,
          { foo: "bar" },
          { name: "NAME", baseDataPath: "BaseDataPath" },
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should prefer configuration over "title" #1', (t) => {
    t.assert.throws(
      () => validate(schemaTitle, { foo: "bar" }, { name: "NAME" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should prefer configuration over "title" #2', (t) => {
    t.assert.throws(
      () =>
        validate(schemaTitle, { foo: "bar" }, { baseDataPath: "BaseDataPath" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should use default values when "title" is broken', (t) => {
    t.assert.throws(
      () => validate(schemaTitleBrone, { foo: "bar" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should work with required properties", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: {
              c: {
                type: "object",
                properties: {
                  d: {
                    type: "string",
                  },
                  e: {
                    type: "string",
                  },
                },
                additionalProperties: true,
                required: ["d", "e"],
              },
            },
          },
          { c: { d: "e" } },
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should work with required properties #2", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: {},
            required: ["d", "e"],
          },
          {},
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should output the type of each property", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: {
              v: {
                type: "object",
                properties: {
                  foo: { type: "boolean" },
                  bar: { type: "integer" },
                },
              },
            },
          },
          { v: 1 },
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should not output the type of a property when it is a composite one", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: {
              v: {
                type: "object",
                properties: {
                  shorthand: { type: "string" },
                  union: { type: ["string", "number"] },
                  nested: {
                    type: "object",
                    properties: { deep: { type: "string" } },
                  },
                  list: { type: "array", items: { type: "string" } },
                  constrained: { type: "number", minimum: 2 },
                },
              },
            },
          },
          { v: 1 },
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should not output the types of an object with many properties", (t) => {
    const properties = {};

    for (let i = 0; i < 20; i++) {
      properties[`property${i}`] = { type: "string" };
    }

    t.assert.throws(
      () =>
        validate(
          { type: "object", properties: { v: { type: "object", properties } } },
          { v: 1 },
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  for (const [not, value] of [
    [{ minimum: 3 }, 5],
    [{ type: "string" }, "foo"],
    [{ enum: [1, 2] }, 1],
  ]) {
    it(`should work with the \`not\` keyword and ${JSON.stringify(not)}`, (t) => {
      t.assert.throws(
        () =>
          validate(
            { type: "object", properties: { v: { not } } },
            { v: value },
          ),
        (error) => {
          t.assert.strictEqual(error.name, "ValidationError");
          t.assert.snapshot(error.message);
          return true;
        },
      );
    });
  }

  it("should work with minProperties properties", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: {},
            minProperties: 1,
          },
          {},
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it("should work with anyOf", (t) => {
    t.assert.throws(
      () =>
        validate(
          {
            type: "object",
            properties: { foo: { type: "number" } },
            unevaluatedProperties: false,
            anyOf: [
              {
                required: ["bar"],
                properties: { bar: { type: "number" } },
              },
              {
                required: ["baz"],
                properties: { baz: { type: "number" } },
              },
            ],
          },
          {},
        ),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should allow to disable validation using "process.env.SKIP_VALIDATION"', () => {
    withSkipValidation("y", ({ validate: freshValidate }) => {
      let errored;

      try {
        freshValidate(schemaTitle, { foo: "bar" }, { name: "NAME" });
      } catch (error) {
        errored = error;
      }

      assert.strictEqual(errored, undefined);
    });
  });

  it('should allow to disable validation using "process.env.SKIP_VALIDATION" #2', () => {
    withSkipValidation("YeS", ({ validate: freshValidate }) => {
      let errored;

      try {
        freshValidate(schemaTitle, { foo: "bar" }, { name: "NAME" });
      } catch (error) {
        errored = error;
      }

      assert.strictEqual(errored, undefined);
    });
  });

  it('should allow to enable validation using "process.env.SKIP_VALIDATION"', (t) => {
    const oldValue = process.env.SKIP_VALIDATION;

    process.env.SKIP_VALIDATION = "n";

    t.assert.throws(
      () => validate(schemaTitle, { foo: "bar" }, { name: "NAME" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );

    process.env.SKIP_VALIDATION = oldValue;
  });

  it('should allow to enable validation using "process.env.SKIP_VALIDATION" #2', (t) => {
    const oldValue = process.env.SKIP_VALIDATION;

    process.env.SKIP_VALIDATION = " FaLse ";

    t.assert.throws(
      () => validate(schemaTitle, { foo: "bar" }, { name: "NAME" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );

    process.env.SKIP_VALIDATION = oldValue;
  });

  it("should allow to disable validation using API", () => {
    let errored;

    disableValidation();

    try {
      validate(schemaTitle, { foo: "bar" }, { name: "NAME" });
    } catch (error) {
      errored = error;
    }

    assert.strictEqual(errored, undefined);

    enableValidation();
  });

  it("should allow to enable validation using API", (t) => {
    disableValidation();
    enableValidation();

    t.assert.throws(
      () => validate(schemaTitle, { foo: "bar" }, { name: "NAME" }),
      (error) => {
        t.assert.strictEqual(error.name, "ValidationError");
        t.assert.snapshot(error.message);
        return true;
      },
    );
  });

  it('should read "process.env.SKIP_VALIDATION" when loaded, not on every validation', () => {
    enableValidation();

    try {
      process.env.SKIP_VALIDATION = "y";

      let errored;

      try {
        validate(schemaTitle, { foo: "bar" }, { name: "NAME" });
      } catch (error) {
        errored = error;
      }

      // the already loaded copy keeps the value it read when it was loaded
      assert.notStrictEqual(errored, undefined);
    } finally {
      enableValidation();
    }
  });

  it("should share the state with other copies of `schema-utils`", () => {
    try {
      disableValidation();

      isolateModules(() => {
        // another copy, as if a dependency depended on a different version

        const api = require("../src/index");

        assert.strictEqual(api.needValidate(), false);

        api.enableValidation();
      });

      // turning it back on in the other copy turns it back on here
      assert.strictEqual(needValidate(), true);
    } finally {
      enableValidation();
    }
  });

  it("should allow to enable and disable validation using API", () => {
    withSkipValidation("unknown", (api) =>
      assert.strictEqual(api.needValidate(), true),
    );
    withSkipValidation("no", (api) =>
      assert.strictEqual(api.needValidate(), true),
    );
    withSkipValidation("yes", (api) =>
      assert.strictEqual(api.needValidate(), false),
    );

    enableValidation();
    assert.strictEqual(process.env.SKIP_VALIDATION, "n");

    process.env.SKIP_VALIDATION = "undefined";

    enableValidation();
    assert.strictEqual(needValidate(), true);

    disableValidation();
    assert.strictEqual(needValidate(), false);
    enableValidation();

    enableValidation();
    enableValidation();
    assert.strictEqual(needValidate(), true);

    enableValidation();
    disableValidation();
    assert.strictEqual(needValidate(), false);
    enableValidation();

    enableValidation();
    assert.strictEqual(process.env.SKIP_VALIDATION, "n");

    disableValidation();
    assert.strictEqual(process.env.SKIP_VALIDATION, "y");
    enableValidation();
    assert.strictEqual(process.env.SKIP_VALIDATION, "n");
  });
});
