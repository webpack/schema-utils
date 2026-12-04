import fs from "fs";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";

import { ValidationError, validate } from "../src/index";

import { getCheck } from "./helpers/precompiled";

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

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
 * @param {EXPECTED_ANY} schema schema
 * @param {EXPECTED_ANY} value value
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

    expect(message).toContain(
      'configuration.value should be one of these:\n   one of the values of "1/values"',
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

    expect(message).toContain("configuration should be an object:");
  });

  it("should format a circular value under a false schema", () => {
    const value = { a: 1 };

    value.self = value;

    const message = getValidationMessage(
      { type: "object", properties: { x: false } },
      { x: value },
    );

    expect(message).toContain("configuration.x boolean schema is false");
    expect(message).toContain('"self": "[Circular]"');
  });

  it("should format recursive items", () => {
    const message = getValidationMessage(
      { type: "array", items: { $ref: "#" } },
      1,
    );

    expect(message).toContain("[(recursive), ...]");
  });

  it("should format recursive additionalProperties", () => {
    const message = getValidationMessage(
      { type: "object", additionalProperties: { $ref: "#" } },
      1,
    );

    expect(message).toContain("object { <key>: (recursive) }");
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

    expect(message).toContain("configuration should be a number.");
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

    expect(message).toContain("configuration should be a number.");
  });

  it("should resolve refs to an anchor and an $anchor", () => {
    expect(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#name" } },
          definitions: { Name: { $id: "#name", type: "string" } },
        },
        { a: 1 },
      ),
    ).toContain("configuration.a should be a string.");
  });

  it("should format the types of the properties in linear time", () => {
    /** @type {Record<string, EXPECTED_ANY>} */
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

    expect(message).toContain("object { x?, y?, … }");
  });

  it("should format required names that are properties of Object.prototype", () => {
    expect(
      getValidationMessage(
        {
          type: "object",
          required: ["constructor"],
          properties: { a: { type: "string" } },
        },
        1,
      ),
    ).toContain("object { constructor, a?: string, … }");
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

    expect(message).toContain("configuration should be one of these:");
    expect(message).toContain("more errors");
  });

  it("should only format the children that can be duplicates", () => {
    /** @type {EXPECTED_ANY} */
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
    const formatValidationError = jest.spyOn(
      ValidationError.prototype,
      "formatValidationError",
    );

    try {
      getValidationMessage(schema, {
        list: Array.from({ length: 5000 }, () => 1),
      });

      // Only the listed errors are formatted, not every one of the 5000
      expect(formatValidationError.mock.calls.length).toBeLessThan(500);
    } finally {
      formatValidationError.mockRestore();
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

    expect(message.match(/configuration should be a string/g)).toHaveLength(1);
  });

  it("should not throw on a value that cannot be serialized", () => {
    const message = getValidationMessage(
      { type: "object", properties: { x: false } },
      // eslint-disable-next-line no-undef, new-cap
      { x: { value: new Object(BigInt(1)) } },
    );

    expect(message).toContain('boolean schema is false ("[Unserializable]")');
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
          /** @type {EXPECTED_ANY} */ ({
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

    expect(message).toContain("configuration should be a string.");
  });

  it("should find an $id in a definition named like a keyword", () => {
    expect(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#item" } },
          definitions: { const: { $id: "#item", type: "string" } },
        },
        1,
      ),
    ).toContain("object { a?: string, … }");
  });

  it("should resolve a $ref against the base URI of the schema it is in", () => {
    expect(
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
      ),
    ).toContain("configuration.list should be an array:\n   [string, ...]");
  });

  it("should not expand an intersection of shared definitions to name a property type", () => {
    /** @type {Record<string, EXPECTED_ANY>} */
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

    expect(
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
      ),
    ).toContain("object { a?: string & string, b?, … }");
  });
});

describe("validate", () => {
  it("should validate with another schema object that has the same $id", () => {
    expect(() =>
      validate({ $id: "same-id", type: "object" }, {}),
    ).not.toThrow();
    expect(() =>
      validate({ $id: "same-id", type: "object" }, {}),
    ).not.toThrow();
    expect(
      getValidationMessage({ $id: "same-id", type: "string" }, 1),
    ).toContain("configuration should be a string.");
    // The last one is registered under the $id, for a ref to it
    expect(() => validate({ $ref: "same-id" }, "a")).not.toThrow();
    expect(getValidationMessage({ $ref: "same-id" }, 1)).toContain(
      "configuration should be a string.",
    );
  });

  it("should check the holes of a sparse array with a precompiled check", () => {
    // eslint-disable-next-line no-sparse-arrays
    const options = [{}, , {}];
    const check = jest.fn(
      (value) => typeof value === "object" && value !== null,
    );

    expect(
      getMessage(() => validate({ type: "object" }, options, undefined, check)),
    ).toContain("configuration[1] should be an object:");
    expect(check).toHaveBeenCalledWith(undefined);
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

    expect(error).toBe(getterError);
  });

  it("should only resolve schemas with a JSON pointer", () => {
    const schema = { type: "object", properties: { a: { $ref: "#/type" } } };

    expect(
      new ValidationError([], schema).getSchemaPart("#/type"),
    ).toBeUndefined();
    expect(
      new ValidationError([], { definitions: { No: false } }).getSchemaPart(
        "#/definitions/No",
      ),
    ).toBe(false);
  });

  it("should resolve a percent-encoded JSON pointer", () => {
    expect(
      getValidationMessage(
        {
          type: "object",
          properties: { a: { $ref: "#/definitions/Name%20x" } },
          definitions: { "Name x": { type: "string" } },
        },
        1,
      ),
    ).toContain("object { a?: string, … }");

    const schema = { definitions: { "a/b": { type: "string" } } };

    // A whole fragment percent-encoded, `~1` is only decoded after the pointer is split
    expect(
      new ValidationError([], schema).getSchemaPart("#%2Fdefinitions%2Fa~1b"),
    ).toBe(schema.definitions["a/b"]);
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

    expect(error.getSchemaPart("#item")).toBe(schema.definitions.Item);
    expect(error.getSchemaPart("https://example.com/other.json#item")).toBe(
      schema.definitions.Other.definitions.Item,
    );
  });

  it("should report an invalid value of a precompiled schema with an external $ref it cannot load", () => {
    const schema = {
      type: "object",
      properties: { name: { $ref: "https://example.com/name.json" } },
    };

    expect(
      getMessage(() => validate(schema, { name: 1 }, undefined, () => false)),
    ).toContain(
      'configuration does not match the schema. It refers to the schema "https://example.com/name.json", which cannot be loaded to tell what is wrong.',
    );
    // Without a check an unresolvable ref is a mistake in the schema
    expect(() => validate(schema, { name: 1 })).toThrow(
      "can't resolve reference",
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

      expect(() =>
        validate(schema, { name: "a" }, undefined, check),
      ).not.toThrow();
      expect(
        getMessage(() => validate(schema, { name: 1 }, undefined, check)),
      ).toContain("configuration.name should be a string.");
    });

    it("should report a ref to a file that cannot be read", () => {
      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./missing.json" } },
      };

      expect(
        getMessage(() => validate(schema, { name: 1 }, undefined, () => false)),
      ).toContain("It refers to the schema");

      let error;

      try {
        validate(schema, { name: 1 });
      } catch (err) {
        error = err;
      }

      expect(error.missingRef).toMatch(/missing\.json$/);
      expect(error.cause.code).toBe("ENOENT");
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

      expect(() => validate(schema, { name: 1 })).toThrow(
        "can't resolve reference",
      );
    });

    it("should load a file with a false schema", () => {
      fs.writeFileSync(path.join(dir, "never.json"), "false");

      const schema = {
        $id: pathToFileURL(path.join(dir, "options.json")).href,
        type: "object",
        properties: { name: { $ref: "./never.json" } },
      };

      expect(
        getMessage(() => validate(schema, { name: 1 }, undefined, () => false)),
      ).toContain("configuration.name boolean schema is false");
    });
  });
});

describe("ValidationError internals", () => {
  it("should format a not that points back to a schema it is in", () => {
    const string = { type: "string" };
    const schema = { not: string };

    string.not = schema;

    expect(() =>
      new ValidationError([], { type: "object" }).formatSchema(schema),
    ).not.toThrow();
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
    expect(error.getSchemaPart("#/definitions/Name/type/x")).toBeUndefined();
    expect(error.getSchemaPart("#/definitions/Missing")).toBeUndefined();
    expect(
      error.getSchemaPart("https://example.com/missing.json#/a"),
    ).toBeUndefined();
    // Not a valid percent-encoding
    expect(error.getSchemaPart("#%E0%A4%A")).toBeUndefined();
  });

  it("should resolve a ref against a relative base", () => {
    const { Other } = schema.definitions.Relative.definitions;

    expect(error.getSchemaPart(Other.$ref, Other)).toBe(
      schema.definitions.Other,
    );
  });

  it("should stop following refs at an unresolved ref and at a cycle", () => {
    const unresolved = { $ref: "#/definitions/Missing" };

    expect(error.resolveRefs(unresolved)).toBe(unresolved);
    expect(error.resolveRefs(schema.definitions.Loop)).toBe(
      schema.definitions.Back,
    );
  });

  it("should count the parts of a type", () => {
    expect(error.countTypeParts(true)).toBe(1);
    expect(error.countTypeParts({ oneOf: [{ type: "string" }] })).toBe(1);
    expect(
      error.countTypeParts({ anyOf: [{ type: "string" }, { type: "number" }] }),
    ).toBe(1);
    expect(error.countTypeParts({ $ref: "#/definitions/Missing" })).toBe(1);
    expect(
      error.countTypeParts({
        allOf: [{ $ref: "#/definitions/Name" }, { $ref: "#/definitions/Name" }],
      }),
    ).toBe(2);
    expect(
      error.countTypeParts({
        if: { type: "string" },
        // eslint-disable-next-line unicorn/no-thenable
        then: { minLength: 1 },
        else: { not: { type: "number" } },
      }),
    ).toBe(3);
    // A cycle is formatted as "(recursive)", one part
    expect(error.countTypeParts(schema.definitions.Loop)).toBe(1);
  });

  it("should stringify a bigint", () => {
    expect(
      getValidationMessage(
        { type: "object", properties: { x: false } },
        // eslint-disable-next-line no-undef, new-cap
        { x: BigInt(1) },
      ),
    ).toContain('"data": "1n"');
  });

  it("should only remove the duplicates among the children at the same path", () => {
    const parentSchema = {
      anyOf: [{ type: "string" }, { type: "string" }, { type: "number" }],
    };
    /**
     * @param {string} instancePath instance path
     * @param {number} branch branch
     * @returns {EXPECTED_ANY} error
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
          /** @type {EXPECTED_ANY} */ ({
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

    expect(message.match(/configuration\.a should be a string/g)).toHaveLength(
      1,
    );
    expect(message).toContain("configuration.b should be a string");
  });
});

describe("validate with a precompiled check", () => {
  it("should not run ajv when every item of an array passes the check", () => {
    const check = jest.fn(() => true);

    expect(() =>
      validate({ type: "object" }, [{}, {}], undefined, check),
    ).not.toThrow();
    expect(check).toHaveBeenCalledTimes(2);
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

      expect(() => validate(schema, 1)).toThrow("can't resolve reference");
    } finally {
      for (const name of fs.readdirSync(dir)) {
        fs.unlinkSync(path.join(dir, name));
      }

      fs.rmdirSync(dir);
    }
  });
});
