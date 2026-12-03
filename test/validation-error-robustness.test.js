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
      $id: "http://example.com/root.json",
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
  });
});
