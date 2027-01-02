import assert from "assert";
import fs from "fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import os from "os";
import path from "path";

import cli from "../src/cli";
import { ValidationError, precompile, validate } from "../src/index";
import parseJson from "../src/util/json";

import { load } from "./helpers/precompiled";

/**
 * `fs.rmSync` needs Node.js 14.14.0
 * @param {string} target file or directory to remove
 */
function remove(target) {
  if (fs.lstatSync(target).isDirectory()) {
    for (const name of fs.readdirSync(target)) {
      remove(path.join(target, name));
    }

    fs.rmdirSync(target);
  } else {
    fs.unlinkSync(target);
  }
}

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

/**
 * @param {EXPECTED_ANY} schema schema
 * @param {EXPECTED_ANY} value value
 * @returns {string | undefined} message of the error, undefined when the value is valid
 */
function getMessage(schema, value) {
  try {
    validate(schema, value);
  } catch (err) {
    if (!(err instanceof ValidationError)) {
      throw err;
    }

    return err.message;
  }

  return undefined;
}

/**
 * @param {EXPECTED_ANY} schema schema
 * @returns {Promise<(value: EXPECTED_ANY) => boolean>} precompiled check
 */
async function getCheck(schema) {
  return load(await precompile(schema));
}

describe("format limits with $data", () => {
  const formatSchema = {
    type: "object",
    properties: {
      format: { type: "string" },
      value: {
        type: "string",
        format: { $data: "1/format" },
        formatMaximum: "2020-01-01",
      },
    },
  };

  it("should not compare with a missing or unknown format", async () => {
    const check = await getCheck(formatSchema);

    for (const options of [
      { value: "2021-01-01" },
      { format: "unknown", value: "2021-01-01" },
      { format: "valueOf", value: "2021-01-01" },
      { format: "__proto__", value: "2021-01-01" },
    ]) {
      assert.strictEqual(getMessage(formatSchema, options), undefined);
      assert.strictEqual(check(options), true);
    }
  });

  it("should still compare with a known format", async () => {
    const check = await getCheck(formatSchema);
    const options = { format: "date", value: "2021-01-01" };

    assert.ok(
      getMessage(formatSchema, options).includes(
        'configuration.value should be <= "2020-01-01"',
      ),
    );
    assert.strictEqual(check(options), false);
  });

  describe("formatExclusiveMaximum with $data", () => {
    const schema = {
      type: "object",
      properties: {
        flag: {},
        value: {
          type: "string",
          format: "date",
          formatMaximum: "2020-01-01",
          formatExclusiveMaximum: { $data: "1/flag" },
        },
      },
    };

    for (const [flag, value, expected] of [
      [true, "2020-01-01", '< "2020-01-01"'],
      [true, "2021-01-01", '< "2020-01-01"'],
      [true, "2019-01-01", undefined],
      [false, "2020-01-01", undefined],
      [false, "2021-01-01", '<= "2020-01-01"'],
      [undefined, "2021-01-01", '<= "2020-01-01"'],
      ["2020-06-01", "2020-06-01", '< "2020-06-01"'],
      ["2020-06-01", "2020-05-01", '<= "2020-01-01"'],
    ]) {
      it(`should use ${JSON.stringify(flag)} as a flag or a limit for ${JSON.stringify(value)}`, async () => {
        const message = getMessage(schema, { flag, value });
        const check = await getCheck(schema);

        if (expected) {
          assert.ok(
            message.includes(`configuration.value should be ${expected}`),
            message,
          );
          // One error, not one of `formatMaximum` too
          assert.strictEqual(message.match(/should be/g).length, 1);
        } else {
          assert.strictEqual(message, undefined);
        }

        assert.strictEqual(check({ flag, value }), !expected);
      });
    }

    it("should only be a flag with formatMaximum", async () => {
      const withoutLimit = {
        type: "object",
        properties: {
          flag: {},
          value: {
            type: "string",
            format: "date",
            formatExclusiveMaximum: { $data: "1/flag" },
          },
        },
      };

      assert.strictEqual(
        getMessage(withoutLimit, { flag: true, value: "2021-01-01" }),
        undefined,
      );
      assert.strictEqual(
        (await getCheck(withoutLimit))({ flag: true, value: "2021-01-01" }),
        true,
      );
    });

    it("should skip a missing $data limit of the flag", () => {
      const dataLimit = {
        type: "object",
        properties: {
          flag: {},
          limit: {},
          value: {
            type: "string",
            format: "date",
            formatMaximum: { $data: "1/limit" },
            formatExclusiveMaximum: { $data: "1/flag" },
          },
        },
      };

      assert.strictEqual(
        getMessage(dataLimit, { flag: true, value: "2021-01-01" }),
        undefined,
      );
      assert.ok(
        getMessage(dataLimit, {
          flag: true,
          limit: "2021-01-01",
          value: "2021-01-01",
        }).includes('configuration.value should be < "2021-01-01"'),
      );
      assert.ok(
        getMessage(dataLimit, {
          flag: true,
          limit: 1,
          value: "2021-01-01",
        }).includes("configuration.value should be < 1"),
      );
    });

    for (const [name, exclusive, limit] of [
      ["false", false, {}],
      ["true without a limit", true, {}],
      [
        "true with a missing $data limit",
        true,
        { formatMaximum: { $data: "1/limit" } },
      ],
    ]) {
      it(`should skip the check with a $data format and a $data flag that is ${name}`, async () => {
        const schema = {
          type: "object",
          properties: {
            format: {},
            exclusive: {},
            limit: {},
            value: {
              type: "string",
              format: { $data: "1/format" },
              formatExclusiveMaximum: { $data: "1/exclusive" },
              ...limit,
            },
          },
        };
        const value = { format: "email", exclusive, value: "a@b.c" };

        assert.strictEqual(getMessage(schema, value), undefined);
        assert.strictEqual((await getCheck(schema))(value), true);
      });
    }

    it("should skip a missing $data limit with a $data format", async () => {
      const schema = {
        type: "object",
        properties: {
          format: {},
          limit: {},
          value: {
            type: "string",
            format: { $data: "1/format" },
            formatMaximum: { $data: "1/limit" },
            formatExclusiveMaximum: true,
          },
        },
      };
      const value = { format: "email", value: "a@b.c" };

      assert.strictEqual(getMessage(schema, value), undefined);
      assert.strictEqual((await getCheck(schema))(value), true);
    });
  });
});

describe("absolutePath", () => {
  it("should take a path from the root of the current drive as absolute", async () => {
    const schema = { type: "string", absolutePath: true };
    const check = await getCheck(schema);

    for (const value of ["\\foo", "\\\\server\\share", "C:\\foo", "/foo"]) {
      assert.strictEqual(getMessage(schema, value), undefined);
      assert.strictEqual(check(value), true);
    }

    assert.ok(
      getMessage({ type: "string", absolutePath: false }, "\\foo").includes(
        'the provided value "\\\\foo" is an absolute path!',
      ),
    );
  });

  it("should report an exclamation mark", () => {
    assert.ok(
      getMessage({ type: "string", absolutePath: true }, "/a!b").includes(
        "contains exclamation mark (!)",
      ),
    );
  });

  it("should take linear time in the amount of rejected paths", () => {
    const schema = {
      type: "object",
      properties: {
        list: { type: "array", items: { type: "string", absolutePath: true } },
      },
    };
    const start = Date.now();
    const message = getMessage(schema, {
      list: Array.from({ length: 100000 }, () => "relative"),
    });

    assert.ok(
      message.includes(
        'configuration.list[0]: The provided value "relative" is not an absolute path!',
      ),
      message,
    );
    // It took more than 10 seconds when every error was concatenated to the ones before
    assert.ok(Date.now() - start < 5000);
  });
});

describe("undefinedAsNull", () => {
  for (const [name, branch] of [
    ["an enum without null", { undefinedAsNull: true, enum: [0, false] }],
    [
      "a keyword failing before it",
      { const: 5, undefinedAsNull: true, enum: [null, 5] },
    ],
    [
      "a key that is not an annotation",
      { undefinedAsNull: true, enum: [null, 0], "x-note": "not stripped" },
    ],
  ]) {
    it(`should not set null for another branch with ${name}`, async () => {
      const schema = {
        type: "object",
        properties: {
          list: {
            type: "array",
            items: { anyOf: [branch, { not: { type: "null" } }] },
          },
        },
      };
      const validated = { list: [undefined] };
      const checked = { list: [undefined] };

      assert.strictEqual(getMessage(schema, validated), undefined);
      assert.strictEqual((await getCheck(schema))(checked), true);
      assert.strictEqual(validated.list[0], undefined);
      assert.strictEqual(checked.list[0], undefined);
    });
  }

  it("should still set null with an enum that has null", async () => {
    const schema = {
      type: "object",
      properties: {
        list: {
          type: "array",
          items: { undefinedAsNull: true, enum: [0, null] },
        },
      },
    };
    const validated = { list: [undefined] };
    const checked = { list: [undefined] };

    assert.strictEqual(getMessage(schema, validated), undefined);
    assert.strictEqual((await getCheck(schema))(checked), true);
    assert.strictEqual(validated.list[0], null);
    assert.strictEqual(checked.list[0], null);
  });

  it("should still set null with webpack schema annotations", async () => {
    // Webpack's `Falsy` definition keeps `cli` / `tsType` (and often `added` /
    // `experimental`) next to `enum` + `undefinedAsNull`. Those keys never
    // validate; treating them as blocking annotations broke `plugins: [cond &&
    // plugin]` when `cond` is undefined (webpack#23924).
    const falsy = {
      description:
        "These values will be ignored by webpack and created to be used with '&&' or '||' to improve readability of configurations.",
      cli: { exclude: true },
      enum: [false, 0, "", null],
      undefinedAsNull: true,
      tsType: "false | 0 | '' | null | undefined",
      added: "5.0.0",
      experimental: true,
    };
    const schema = {
      type: "object",
      properties: {
        plugins: {
          type: "array",
          items: {
            anyOf: [
              falsy,
              {
                type: "object",
                additionalProperties: true,
                properties: { apply: { instanceof: "Function" } },
                required: ["apply"],
              },
            ],
          },
        },
      },
    };
    const validated = { plugins: [undefined] };
    const checked = { plugins: [undefined] };

    assert.strictEqual(getMessage(schema, validated), undefined);
    assert.strictEqual((await getCheck(schema))(checked), true);
    assert.strictEqual(validated.plugins[0], null);
    assert.strictEqual(checked.plugins[0], null);
  });

  it("should not set null with a type, undefined fails a type anyway", () => {
    const options = { list: [undefined] };

    getMessage(
      {
        type: "object",
        properties: {
          list: {
            type: "array",
            items: { type: "null", undefinedAsNull: true, enum: [null] },
          },
        },
      },
      options,
    );

    assert.strictEqual(options.list[0], undefined);
  });
});

describe("precompile", () => {
  /** @type {string} */
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-utils-"));
  });

  afterEach(() => {
    remove(dir);
  });

  /**
   * @param {string} name file name
   * @param {string} content content
   * @returns {string} path of the file
   */
  function write(name, content) {
    const file = path.join(dir, name);

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);

    return file;
  }

  /**
   * @param {string[]} args arguments
   * @returns {Promise<{ exitCode: number, error: string[] }>} result
   */
  async function runCli(args) {
    /** @type {string[]} */
    const error = [];
    const exitCode = await cli(args, {
      log: () => {},
      error: (message) => error.push(message),
    });

    return { exitCode, error };
  }

  /**
   * @param {string} file path of the check
   * @returns {(value: EXPECTED_ANY) => boolean} check
   */
  function loadFile(file) {
    return load(fs.readFileSync(file, "utf8"));
  }

  it("should give the same result as validate when a branch fails early", async () => {
    // A failing `const` stopped the branch before `undefinedAsNull`, without `allErrors`
    const schema = {
      type: "object",
      properties: {
        list: {
          type: "array",
          items: {
            anyOf: [
              { const: 5, undefinedAsNull: true, enum: [null, 5] },
              { type: "number" },
            ],
          },
        },
      },
    };

    assert.ok(
      getMessage(schema, { list: [undefined] }).includes(
        "configuration.list[0] should be one of these:",
      ),
    );
    assert.strictEqual((await getCheck(schema))({ list: [undefined] }), false);
  });

  it("should read package.json and schemas with a byte order mark", async () => {
    write("package.json", `\uFEFF${JSON.stringify({ type: "module" })}`);

    const schemaPath = write(
      "options.json",
      `\uFEFF${JSON.stringify({ type: "string" })}`,
    );
    const result = await runCli(["precompile", schemaPath]);

    assert.deepStrictEqual(result, { exitCode: 0, error: [] });
    assert.match(
      fs.readFileSync(path.join(dir, "options.check.js"), "utf8"),
      /export default/,
    );
    assert.deepStrictEqual(parseJson("\uFEFF[1]"), [1]);
  });

  it("should resolve a cross-file $ref of a schema with a relative $id", async () => {
    write(
      "definitions.json",
      JSON.stringify({ definitions: { Name: { type: "string" } } }),
    );

    const schemaPath = write(
      "options.json",
      JSON.stringify({
        $id: "options.json",
        type: "object",
        properties: { name: { $ref: "definitions.json#/definitions/Name" } },
      }),
    );
    const result = await runCli(["precompile", schemaPath]);

    assert.deepStrictEqual(result, { exitCode: 0, error: [] });

    const check = loadFile(path.join(dir, "options.check.js"));

    assert.strictEqual(check({ name: "a" }), true);
    assert.strictEqual(check({ name: 1 }), false);
    // The URL is made relative again, the code is the same on every machine
    assert.doesNotMatch(
      fs.readFileSync(path.join(dir, "options.check.js"), "utf8"),
      /file:/,
    );
  });

  it("should keep an absolute $id", async () => {
    const schemaPath = write(
      "options.json",
      JSON.stringify({
        $id: "https://example.com/options.json",
        type: "string",
      }),
    );

    assert.deepStrictEqual(await runCli(["precompile", schemaPath]), {
      exitCode: 0,
      error: [],
    });
    assert.ok(
      fs
        .readFileSync(path.join(dir, "options.check.js"), "utf8")
        .includes("https://example.com/options.json"),
    );
  });

  it("should keep $ref targets outside of definitions", async () => {
    const schema = {
      type: "object",
      properties: {
        a: { $ref: "#/components/Name" },
        b: { $ref: "#/x~1y/0" },
        d: { $ref: "#/components/Nested/inner" },
      },
      components: {
        Name: { type: "string", description: "Dropped" },
        Nested: { inner: { type: "boolean" } },
        Unused: { type: "null", description: "Unused" },
      },
      "x/y": [{ type: "integer" }],
    };
    const code = await precompile(schema);
    const check = load(code);

    assert.strictEqual(check({ a: "a", b: 1, d: true }), true);
    assert.strictEqual(check({ a: 1 }), false);
    assert.strictEqual(check({ b: 1.5 }), false);
    assert.strictEqual(check({ d: 1 }), false);
    assert.doesNotMatch(code, /Dropped|Unused/, code);
  });

  it("should keep a value a pointer runs through without a schema there", async () => {
    const schema = {
      type: "object",
      properties: { a: { $ref: "#/components/Name" } },
      components: {
        Name: { type: "string", description: "Text" },
        // Never compiled, its `$ref` points into the description of `Name`
        Unused: { $ref: "#/components/Name/description/x" },
      },
    };
    const check = load(await precompile(schema));

    assert.strictEqual(check({ a: "a" }), true);
    assert.strictEqual(check({ a: 1 }), false);
  });

  it("should keep $ref targets of a schema with an $id and of a loaded file", async () => {
    write(
      "definitions.json",
      JSON.stringify({ custom: { Name: { type: "string" } } }),
    );

    const schemaPath = write(
      "options.json",
      JSON.stringify({
        type: "object",
        properties: {
          a: { $ref: "definitions.json#/custom/Name" },
          b: { $ref: "nested.json#/custom/Count" },
          c: { $ref: "#nested" },
        },
        definitions: {
          Nested: {
            $id: "nested.json",
            custom: { Count: { type: "number" } },
          },
          Anchor: { $id: "#nested", type: "boolean" },
        },
      }),
    );

    assert.deepStrictEqual(await runCli(["precompile", schemaPath]), {
      exitCode: 0,
      error: [],
    });

    const check = loadFile(path.join(dir, "options.check.js"));

    assert.strictEqual(check({ a: "a", b: 1, c: true }), true);
    assert.strictEqual(check({ a: 1 }), false);
    assert.strictEqual(check({ b: "a" }), false);
  });

  it("should keep an $id a kept pointer runs through", async () => {
    const schema = {
      $id: "https://example.com/schemas/root.json",
      type: "object",
      properties: { a: { $ref: "#/components/Scoped/definitions/Value" } },
      components: {
        Scoped: {
          $id: "nested/",
          description: "Dropped",
          definitions: { Value: { $ref: "value.json" } },
        },
      },
    };
    /** @type {Record<string, EXPECTED_ANY>} */
    const files = {
      "https://example.com/schemas/nested/value.json": { type: "string" },
      "https://example.com/schemas/value.json": { type: "number" },
    };
    const code = await precompile(schema, {
      loadSchema: async (uri) => files[uri],
    });
    const check = load(code);

    assert.strictEqual(check({ a: "a" }), true);
    assert.strictEqual(check({ a: 1 }), false);
    assert.doesNotMatch(code, /Dropped/, code);
  });

  it("should keep $ref targets of a file a file loaded later points to", async () => {
    write("b.json", JSON.stringify({ $ref: "options.json#/components/Name" }));

    const schemaPath = write(
      "options.json",
      JSON.stringify({
        type: "object",
        properties: { a: { $ref: "b.json" } },
        components: { Name: { type: "string" } },
      }),
    );

    assert.deepStrictEqual(await runCli(["precompile", schemaPath]), {
      exitCode: 0,
      error: [],
    });

    const check = loadFile(path.join(dir, "options.check.js"));

    assert.strictEqual(check({ a: "a" }), true);
    assert.strictEqual(check({ a: 1 }), false);
  });

  // A double quote is not allowed in file names on Windows
  (process.platform === "win32" ? describe.skip : describe)(
    "file names with a double quote",
    () => {
      it("should write valid code", async () => {
        write(
          'we"ird/de"fs.json',
          JSON.stringify({
            definitions: {
              Name: {
                anyOf: [
                  { type: "string" },
                  { type: "array", items: { $ref: "#/definitions/Name" } },
                ],
              },
            },
          }),
        );

        const schemaPath = write(
          'we"ird/opt"ions.json',
          JSON.stringify({
            type: "object",
            properties: {
              name: { $ref: "de%22fs.json#/definitions/Name" },
              self: { $ref: "#" },
            },
          }),
        );

        assert.deepStrictEqual(await runCli(["precompile", schemaPath]), {
          exitCode: 0,
          error: [],
        });

        const check = loadFile(path.join(dir, 'we"ird/opt"ions.check.js'));

        assert.strictEqual(check({ name: ["a", ["b"]] }), true);
        assert.strictEqual(check({ name: 1 }), false);
      });
    },
  );
});

describe("ValidationError", () => {
  it("should resolve an anchor in a schema with a relative $id", () => {
    const schema = {
      $id: "options.json",
      type: "object",
      properties: { a: { $ref: "#item" } },
      definitions: { Item: { $id: "#item", type: "string" } },
    };

    assert.strictEqual(
      new ValidationError([], schema).getSchemaPart("#item"),
      schema.definitions.Item,
    );
    assert.ok(getMessage(schema, 1).includes("object { a?: string, … }"));
  });

  it("should keep the leading slash of a relative $id", () => {
    const schema = {
      $id: "/options.json",
      type: "object",
      required: ["a"],
      properties: { a: { $id: "#value", $ref: "#/definitions/value" } },
      definitions: { value: { type: "string" } },
    };

    assert.strictEqual(
      new ValidationError([], schema).getSchemaPart(
        "#/definitions/value",
        schema.properties.a,
      ),
      schema.definitions.value,
    );
    assert.ok(
      getMessage(schema, {}).includes(
        "configuration misses the property 'a'. Should be:\n   string",
      ),
    );
  });

  it("should keep a relative $id when the base cannot be resolved against", () => {
    const schema = {
      $id: "http://[invalid",
      definitions: { Item: { $id: "item.json", type: "string" } },
    };

    assert.strictEqual(
      new ValidationError([], schema).getSchemaPart("item.json"),
      schema.definitions.Item,
    );
  });

  it("should show a boolean schema of a missing required property", () => {
    assert.ok(
      getMessage(
        { type: "object", required: ["x"], properties: { x: true } },
        {},
      ).includes("configuration misses the property 'x'. Should be:\n   true"),
    );
  });
});
