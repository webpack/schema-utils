import assert from "assert";
import fs from "fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";

import { ValidationError, validate } from "../src/index";

import { getCheck } from "./helpers/precompiled";

/**
 * @param {() => void} fn function expected to throw a `ValidationError`
 * @returns {string} message of the error
 */
function getMessage(fn) {
  try {
    fn();
  } catch (err) {
    if (!(err instanceof ValidationError)) {
      throw err;
    }

    return err.message;
  }

  throw new Error("Expected a ValidationError");
}

/**
 * @param {import("../src/validate").Schema} schema schema
 * @param {unknown} value value
 * @returns {string} message of the error
 */
function getValidationMessage(schema, value) {
  return getMessage(() => validate(schema, value));
}

describe("ValidationError", () => {
  it("should format an enum with $data", () => {
    const message = getValidationMessage(
      {
        type: "object",
        properties: {
          values: { type: "array" },
          value: { enum: { $data: "1/values" } },
        },
      },
      { values: [1], value: 2 },
    );

    assert.ok(
      message.includes(
        'configuration.value should be one of these:\n   one of the values of "1/values"',
      ),
      message,
    );
  });

  it("should format the schema of an object with required $data", () => {
    const message = getValidationMessage(
      {
        type: "object",
        properties: { names: { type: "array" } },
        required: { $data: "0/names" },
      },
      1,
    );

    assert.ok(message.includes("configuration should be an object:"), message);
  });

  it("should format a circular value under a false schema", () => {
    const value = { a: 1 };

    value.self = value;

    const message = getValidationMessage(
      { type: "object", properties: { x: false } },
      { x: value },
    );

    assert.ok(
      message.includes("configuration.x boolean schema is false"),
      message,
    );
    assert.ok(message.includes('"self": "[Circular]"'), message);
  });

  it("should format recursive items", () => {
    const message = getValidationMessage(
      { type: "array", items: { $ref: "#" } },
      1,
    );

    assert.ok(message.includes("[(recursive), ...]"), message);
  });

  it("should format recursive additionalProperties", () => {
    const message = getValidationMessage(
      { type: "object", additionalProperties: { $ref: "#" } },
      1,
    );

    assert.ok(message.includes("object { <key>: (recursive) }"), message);
  });

  it("should not hang on a ref to an anchor", () => {
    const schema = {
      $ref: "#/definitions/A",
      definitions: {
        A: { $ref: "#a" },
        B: { $id: "#a", type: "number" },
      },
    };

    const message = getMessage(() => {
      throw new ValidationError(
        [
          {
            keyword: "type",
            instancePath: "",
            schemaPath: "#/type",
            params: { type: "number" },
            parentSchema: schema.definitions.A,
          },
        ],
        schema,
      );
    });

    assert.ok(message.includes("configuration should be a number."), message);
  });

  it("should not hang on a ref to an $id", () => {
    const schema = {
      $id: "https://example.com/root.json",
      $ref: "#/definitions/A",
      definitions: {
        A: { $ref: "b.json" },
        B: { $id: "b.json", type: "number" },
      },
    };

    const message = getMessage(() => {
      throw new ValidationError(
        [
          {
            keyword: "type",
            instancePath: "",
            schemaPath: "#/type",
            params: { type: "number" },
            parentSchema: schema.definitions.A,
          },
        ],
        schema,
      );
    });

    assert.ok(message.includes("configuration should be a number."), message);
  });

  it("should resolve refs to an anchor and an $anchor", () => {
    assert.ok(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#name" } },
          definitions: { Name: { $id: "#name", type: "string" } },
        },
        { a: 1 },
      ).includes("configuration.a should be a string."),
    );
  });

  it("should format the types of the properties in linear time", () => {
    /** @type {Record<string, unknown>} */
    const definitions = {};
    const depth = 40;

    for (let i = 0; i < depth; i++) {
      definitions[`d${i}`] = {
        type: "object",
        properties: {
          x: { $ref: `#/definitions/d${i + 1}` },
          y: { $ref: `#/definitions/d${i + 1}` },
        },
      };
    }

    definitions[`d${depth}`] = { type: "string" };

    const message = getValidationMessage(
      { $ref: "#/definitions/d0", definitions },
      1,
    );

    assert.ok(message.includes("object { x?, y?, … }"), message);
  });

  it("should format required names that are properties of Object.prototype", () => {
    assert.ok(
      getValidationMessage(
        {
          type: "object",
          required: ["constructor"],
          properties: { a: { type: "string" } },
        },
        1,
      ).includes("object { constructor, a?: string, … }"),
    );
  });

  it("should not nest the errors of sibling items in each other", () => {
    const length = 20000;
    const message = getValidationMessage(
      {
        anyOf: [
          {
            type: "object",
            properties: {
              list: {
                type: "array",
                items: { anyOf: [{ type: "string" }, { type: "number" }] },
              },
            },
          },
          { type: "string" },
        ],
      },
      { list: Array.from({ length }, () => true) },
    );

    assert.ok(
      message.includes("configuration should be one of these:"),
      message,
    );
    assert.ok(message.includes("more errors"), message);
  });

  it("should only format the children that can be duplicates", (t) => {
    /** @type {{ type: string, properties: Record<string, { type: string, description: string }> }} */
    const item = { type: "object", properties: {} };

    for (let i = 0; i < 50; i++) {
      item.properties[`p${i}`] = { type: "string", description: "x" };
    }

    const schema = {
      anyOf: [
        {
          type: "object",
          properties: { list: { type: "array", items: item } },
        },
        { type: "string" },
      ],
    };
    const formatValidationError = t.mock.method(
      ValidationError.prototype,
      "formatValidationError",
    );

    try {
      getValidationMessage(schema, {
        list: Array.from({ length: 5000 }, () => 1),
      });

      // Only the listed errors are formatted, not every one of the 5000
      t.assert.ok(formatValidationError.mock.callCount() < 500);
    } finally {
      formatValidationError.mock.restore();
    }
  });

  it("should still remove duplicate children", () => {
    const definition = { type: "string" };
    const message = getValidationMessage(
      {
        definitions: { Name: definition },
        anyOf: [
          { $ref: "#/definitions/Name" },
          { $ref: "#/definitions/Name" },
          { type: "number" },
        ],
      },
      true,
    );

    assert.strictEqual(
      message.match(/configuration should be a string/g).length,
      1,
    );
  });

  it("should not throw on a value that cannot be serialized", () => {
    const message = getValidationMessage(
      { type: "object", properties: { x: false } },
      // eslint-disable-next-line no-undef, new-cap
      { x: { value: new Object(BigInt(1)) } },
    );

    assert.ok(
      message.includes('boolean schema is false ("[Unserializable]")'),
      message,
    );
  });

  it("should keep the first of the same child error passed twice", () => {
    const child = {
      keyword: "type",
      instancePath: "",
      schemaPath: "#/anyOf/0/type",
      params: { type: "string" },
      parentSchema: { type: "string" },
    };
    const parentSchema = { anyOf: [{ type: "string" }, { type: "number" }] };

    const message = getMessage(() => {
      throw new ValidationError(
        [
          /** @type {import("../src/validate").SchemaUtilErrorObject} */ ({
            keyword: "anyOf",
            instancePath: "",
            schemaPath: "#/anyOf",
            params: {},
            schema: parentSchema.anyOf,
            parentSchema,
            children: [child, child],
          }),
        ],
        parentSchema,
      );
    });

    assert.ok(message.includes("configuration should be a string."), message);
  });

  it("should find an $id in a definition named like a keyword", () => {
    assert.ok(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#item" } },
          definitions: { const: { $id: "#item", type: "string" } },
        },
        1,
      ).includes("object { a?: string, … }"),
    );
  });

  it("should resolve a $ref against the base URI of the schema it is in", () => {
    assert.ok(
      getValidationMessage(
        {
          $id: "https://example.com/root.json",
          type: "object",
          definitions: { Item: { type: "number" } },
          properties: {
            list: {
              $id: "nested/list.json",
              type: "array",
              items: { $ref: "#/definitions/Item" },
              definitions: { Item: { type: "string" } },
            },
          },
        },
        { list: 1 },
      ).includes("configuration.list should be an array:\n   [string, ...]"),
    );
  });

  it("should not expand an intersection of shared definitions to name a property type", () => {
    /** @type {Record<string, unknown>} */
    const definitions = {};
    const depth = 40;

    for (let i = 0; i < depth; i++) {
      definitions[`d${i}`] = {
        allOf: [
          { $ref: `#/definitions/d${i + 1}` },
          { $ref: `#/definitions/d${i + 1}` },
        ],
      };
    }

    definitions[`d${depth}`] = { type: "string" };

    assert.ok(
      getValidationMessage(
        {
          type: "object",
          properties: {
            a: { $ref: `#/definitions/d${depth - 1}` },
            b: { $ref: "#/definitions/d0" },
          },
          definitions,
        },
        1,
      ).includes("object { a?: string & string, b?, … }"),
    );
  });
});

describe("validate", () => {
  it("should validate with another schema object that has the same $id", () => {
    validate({ $id: "same-id", type: "object" }, {});
    validate({ $id: "same-id", type: "object" }, {});
    assert.ok(
      getValidationMessage({ $id: "same-id", type: "string" }, 1).includes(
        "configuration should be a string.",
      ),
    );
    // The last one is registered under the $id, for a ref to it
    validate({ $ref: "same-id" }, "a");
    assert.ok(
      getValidationMessage({ $ref: "same-id" }, 1).includes(
        "configuration should be a string.",
      ),
    );
  });

  it("should check the holes of a sparse array with a precompiled check", (t) => {
    // eslint-disable-next-line no-sparse-arrays
    const options = [{}, , {}];
    const check = t.mock.fn(
      (value) => typeof value === "object" && value !== null,
    );

    t.assert.ok(
      getMessage(() =>
        validate({ type: "object" }, options, undefined, check),
      ).includes("configuration[1] should be an object:"),
    );
    t.assert.deepStrictEqual(
      check.mock.calls.map((call) => call.arguments),
      [[{}], [undefined]],
    );
  });

  it("should not replace an error thrown while validating with a missing ref error", () => {
    // Looks like the error of a missing ref, but it is thrown by the value, not by compiling
    const getterError = Object.assign(new Error("getter"), {
      missingRef: "https://example.com/name.json",
    });
    const options = [
      1,
      {
        get value() {
          throw getterError;
        },
      },
    ];
    let error;

    try {
      validate(
        {
          type: "object",
          properties: { value: { type: "string" } },
        },
        options,
        undefined,
        () => false,
      );
    } catch (err) {
      error = err;
    }

    assert.strictEqual(error, getterError);
  });

  it("should only resolve schemas with a JSON pointer", () => {
    const schema = { type: "object", properties: { a: { $ref: "#/type" } } };

    assert.strictEqual(
      new ValidationError([], schema).getSchemaPart("#/type"),
      undefined,
    );
    assert.strictEqual(
      new ValidationError([], { definitions: { No: false } }).getSchemaPart(
        "#/definitions/No",
      ),
      false,
    );
  });

  it("should resolve a percent-encoded JSON pointer", () => {
    assert.ok(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#/definitions/Name%20x" } },
          definitions: { "Name x": { type: "string" } },
        },
        1,
      ).includes("object { a?: string, … }"),
    );

    const schema = { definitions: { "a/b": { type: "string" } } };

    // A whole fragment percent-encoded, `~1` is only decoded after the pointer is split
    assert.strictEqual(
      new ValidationError([], schema).getSchemaPart("#%2Fdefinitions%2Fa~1b"),
      schema.definitions["a/b"],
    );
  });

  it("should keep an anchor in its own document", () => {
    const schema = {
      type: "object",
      properties: { a: { $ref: "#item" } },
      definitions: {
        Item: { $id: "#item", type: "string" },
        Other: {
          $id: "https://example.com/other.json",
          definitions: { Item: { $anchor: "item", type: "number" } },
        },
      },
    };
    const error = new ValidationError([], schema);

    assert.strictEqual(error.getSchemaPart("#item"), schema.definitions.Item);
    assert.strictEqual(
      error.getSchemaPart("https://example.com/other.json#item"),
      schema.definitions.Other.definitions.Item,
    );
  });

  it("should report an invalid value of a precompiled schema with an external $ref it cannot load", () => {
    const schema = {
      type: "object",
      properties: { name: { $ref: "https://example.com/name.json" } },
    };

    assert.ok(
      getMessage(() =>
        validate(schema, { name: 1 }, undefined, () => false),
      ).includes(
        'configuration does not match the schema. It refers to the schema "https://example.com/name.json", which cannot be loaded to tell what is wrong.',
      ),
    );
    // Without a check an unresolvable ref is a mistake in the schema
    assert.throws(
      () => validate(schema, { name: 1 }),
      /can't resolve reference/,
    );
  });

  describe("with an external $ref to a file", () => {
    /** @type {string} */
    let dir;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-utils-"));
    });

    afterEach(() => {
      for (const name of fs.readdirSync(dir)) {
        fs.unlinkSync(path.join(dir, name));
      }

      fs.rmdirSync(dir);
    });

    it("should report what is wrong with an invalid value of a precompiled schema", async () => {
      fs.writeFileSync(
        path.join(dir, "definitions.json"),
        JSON.stringify({ definitions: { Name: { type: "string" } } }),
      );

      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./definitions.json#/definitions/Name" } },
      };
      const check = await getCheck(schema);

      validate(schema, { name: "a" }, undefined, check);
      assert.ok(
        getMessage(() =>
          validate(schema, { name: 1 }, undefined, check),
        ).includes("configuration.name should be a string."),
      );
    });

    it("should report a ref to a file that cannot be read", () => {
      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./missing.json" } },
      };

      assert.ok(
        getMessage(() =>
          validate(schema, { name: 1 }, undefined, () => false),
        ).includes("It refers to the schema"),
      );

      let error;

      try {
        validate(schema, { name: 1 });
      } catch (err) {
        error = err;
      }

      assert.match(error.missingRef, /missing\.json$/, error.missingRef);
      assert.strictEqual(error.cause.code, "ENOENT");
    });

    it("should report a ref into a file that does not have the target", () => {
      fs.writeFileSync(
        path.join(dir, "definitions.json"),
        JSON.stringify({ definitions: {} }),
      );

      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./definitions.json#/definitions/Name" } },
      };

      assert.throws(
        () => validate(schema, { name: 1 }),
        /can't resolve reference/,
      );
    });

    it("should load a file with a false schema", () => {
      fs.writeFileSync(path.join(dir, "never.json"), "false");

      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./never.json" } },
      };

      assert.ok(
        getMessage(() =>
          validate(schema, { name: 1 }, undefined, () => false),
        ).includes("configuration.name boolean schema is false"),
      );
    });
  });
});

describe("ValidationError internals", () => {
  it("should format a not that points back to a schema it is in", () => {
    const string = { type: "string" };
    const schema = { not: string };

    string.not = schema;

    assert.strictEqual(
      typeof new ValidationError([], { type: "object" }).formatSchema(schema),
      "string",
    );
  });

  const schema = {
    definitions: {
      Name: { type: "string" },
      Loop: { $ref: "#/definitions/Back" },
      Back: { $ref: "#/definitions/Loop" },
      Relative: {
        $id: "relative.json",
        definitions: { Other: { $ref: "other.json" } },
      },
      Other: { $id: "other.json", type: "number" },
    },
  };
  const error = new ValidationError([], schema);

  it("should not resolve what is not there", () => {
    assert.strictEqual(
      error.getSchemaPart("#/definitions/Name/type/x"),
      undefined,
    );
    assert.strictEqual(error.getSchemaPart("#/definitions/Missing"), undefined);
    assert.strictEqual(
      error.getSchemaPart("https://example.com/missing.json#/a"),
      undefined,
    );
    // Not a valid percent-encoding
    assert.strictEqual(error.getSchemaPart("#%E0%A4%A"), undefined);
  });

  it("should resolve a ref against a relative base", () => {
    const { Other } = schema.definitions.Relative.definitions;

    assert.strictEqual(
      error.getSchemaPart(Other.$ref, Other),
      schema.definitions.Other,
    );
  });

  it("should stop following refs at an unresolved ref and at a cycle", () => {
    const unresolved = { $ref: "#/definitions/Missing" };

    assert.strictEqual(error.resolveRefs(unresolved), unresolved);
    assert.strictEqual(
      error.resolveRefs(schema.definitions.Loop),
      schema.definitions.Back,
    );
  });

  it("should count the parts of a type", () => {
    assert.strictEqual(error.countTypeParts(true), 1);
    assert.strictEqual(
      error.countTypeParts({ oneOf: [{ type: "string" }] }),
      1,
    );
    assert.strictEqual(
      error.countTypeParts({ anyOf: [{ type: "string" }, { type: "number" }] }),
      1,
    );
    assert.strictEqual(
      error.countTypeParts({ $ref: "#/definitions/Missing" }),
      1,
    );
    assert.strictEqual(
      error.countTypeParts({
        allOf: [{ $ref: "#/definitions/Name" }, { $ref: "#/definitions/Name" }],
      }),
      2,
    );
    assert.strictEqual(
      error.countTypeParts({
        if: { type: "string" },
        // eslint-disable-next-line unicorn/no-thenable
        then: { minLength: 1 },
        else: { not: { type: "number" } },
      }),
      3,
    );
    // A cycle is formatted as "(recursive)", one part
    assert.strictEqual(error.countTypeParts(schema.definitions.Loop), 1);
  });

  it("should stringify a bigint", () => {
    assert.ok(
      getValidationMessage(
        { type: "object", properties: { x: false } },
        // eslint-disable-next-line no-undef, new-cap
        { x: BigInt(1) },
      ).includes('"data": "1n"'),
    );
  });

  it("should only remove the duplicates among the children at the same path", () => {
    const parentSchema = {
      anyOf: [{ type: "string" }, { type: "string" }, { type: "number" }],
    };
    /**
     * @param {string} instancePath instance path
     * @param {number} branch branch
     * @returns {import("../src/validate").SchemaUtilErrorObject} error
     */
    const typeError = (instancePath, branch) => ({
      keyword: "type",
      instancePath,
      schemaPath: `#/anyOf/${branch}/type`,
      params: { type: "string" },
      parentSchema: { type: "string" },
    });

    const message = getMessage(() => {
      throw new ValidationError(
        [
          /** @type {import("../src/validate").SchemaUtilErrorObject} */ ({
            keyword: "anyOf",
            instancePath: "",
            schemaPath: "#/anyOf",
            params: {},
            schema: parentSchema.anyOf,
            parentSchema,
            children: [
              typeError("/a", 0),
              typeError("/a", 1),
              typeError("/b", 2),
            ],
          }),
        ],
        parentSchema,
      );
    });

    assert.strictEqual(
      message.match(/configuration\.a should be a string/g).length,
      1,
    );
    assert.ok(message.includes("configuration.b should be a string"), message);
  });
});

describe("validate with a precompiled check", () => {
  it("should not run ajv when every item of an array passes the check", (t) => {
    const check = t.mock.fn(() => true);

    validate({ type: "object" }, [{}, {}], undefined, check);
    t.assert.strictEqual(check.mock.callCount(), 2);
  });

  it("should give up loading a chain of too many files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-utils-"));
    const files = 102;

    try {
      for (let i = 0; i < files; i++) {
        fs.writeFileSync(
          path.join(dir, `${i}.json`),
          JSON.stringify(
            i === files - 1 ? { type: "string" } : { $ref: `./${i + 1}.json` },
          ),
        );
      }

      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        $ref: "./0.json",
      };

      assert.throws(() => validate(schema, 1), /can't resolve reference/);
    } finally {
      for (const name of fs.readdirSync(dir)) {
        fs.unlinkSync(path.join(dir, name));
      }

      fs.rmdirSync(dir);
    }
  });
});
