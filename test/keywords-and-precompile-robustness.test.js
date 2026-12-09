import fs from "fs";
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
      expect(getMessage(formatSchema, options)).toBeUndefined();
      expect(check(options)).toBe(true);
    }
  });

  it("should still compare with a known format", async () => {
    const check = await getCheck(formatSchema);
    const options = { format: "date", value: "2021-01-01" };

    expect(getMessage(formatSchema, options)).toContain(
      'configuration.value should be <= "2020-01-01"',
    );
    expect(check(options)).toBe(false);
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

    it.each([
      [true, "2020-01-01", '< "2020-01-01"'],
      [true, "2021-01-01", '< "2020-01-01"'],
      [true, "2019-01-01", undefined],
      [false, "2020-01-01", undefined],
      [false, "2021-01-01", '<= "2020-01-01"'],
      [undefined, "2021-01-01", '<= "2020-01-01"'],
      ["2020-06-01", "2020-06-01", '< "2020-06-01"'],
      ["2020-06-01", "2020-05-01", '<= "2020-01-01"'],
    ])(
      "should use %p as a flag or a limit for %p",
      async (flag, value, expected) => {
        const message = getMessage(schema, { flag, value });
        const check = await getCheck(schema);

        if (expected) {
          expect(message).toContain(
            `configuration.value should be ${expected}`,
          );
          // One error, not one of `formatMaximum` too
          expect(message.match(/should be/g)).toHaveLength(1);
        } else {
          expect(message).toBeUndefined();
        }

        expect(check({ flag, value })).toBe(!expected);
      },
    );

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

      expect(
        getMessage(withoutLimit, { flag: true, value: "2021-01-01" }),
      ).toBeUndefined();
      expect(
        (await getCheck(withoutLimit))({ flag: true, value: "2021-01-01" }),
      ).toBe(true);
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

      expect(
        getMessage(dataLimit, { flag: true, value: "2021-01-01" }),
      ).toBeUndefined();
      expect(
        getMessage(dataLimit, {
          flag: true,
          limit: "2021-01-01",
          value: "2021-01-01",
        }),
      ).toContain('configuration.value should be < "2021-01-01"');
      expect(
        getMessage(dataLimit, { flag: true, limit: 1, value: "2021-01-01" }),
      ).toContain("configuration.value should be < 1");
    });

    it.each([
      ["false", false, {}],
      ["true without a limit", true, {}],
      [
        "true with a missing $data limit",
        true,
        { formatMaximum: { $data: "1/limit" } },
      ],
    ])(
      "should skip the check with a $data format and a $data flag that is %s",
      async (name, exclusive, limit) => {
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

        expect(getMessage(schema, value)).toBeUndefined();
        expect((await getCheck(schema))(value)).toBe(true);
      },
    );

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

      expect(getMessage(schema, value)).toBeUndefined();
      expect((await getCheck(schema))(value)).toBe(true);
    });
  });
});

describe("absolutePath", () => {
  it("should take a path from the root of the current drive as absolute", async () => {
    const schema = { type: "string", absolutePath: true };
    const check = await getCheck(schema);

    for (const value of ["\\foo", "\\\\server\\share", "C:\\foo", "/foo"]) {
      expect(getMessage(schema, value)).toBeUndefined();
      expect(check(value)).toBe(true);
    }

    expect(
      getMessage({ type: "string", absolutePath: false }, "\\foo"),
    ).toContain('the provided value "\\\\foo" is an absolute path!');
  });

  it("should report an exclamation mark", () => {
    expect(
      getMessage({ type: "string", absolutePath: true }, "/a!b"),
    ).toContain("contains exclamation mark (!)");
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

    expect(message).toContain(
      'configuration.list[0]: The provided value "relative" is not an absolute path!',
    );
    // It took more than 10 seconds when every error was concatenated to the ones before
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

describe("undefinedAsNull", () => {
  it.each([
    ["an enum without null", { undefinedAsNull: true, enum: [0, false] }],
    [
      "a keyword failing before it",
      { const: 5, undefinedAsNull: true, enum: [null, 5] },
    ],
    [
      "a key that is not an annotation",
      { undefinedAsNull: true, enum: [null, 0], "x-note": "not stripped" },
    ],
  ])("should not set null for another branch with %s", async (name, branch) => {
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

    expect(getMessage(schema, validated)).toBeUndefined();
    expect((await getCheck(schema))(checked)).toBe(true);
    expect(validated.list[0]).toBeUndefined();
    expect(checked.list[0]).toBeUndefined();
  });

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

    expect(getMessage(schema, validated)).toBeUndefined();
    expect((await getCheck(schema))(checked)).toBe(true);
    expect(validated.list[0]).toBeNull();
    expect(checked.list[0]).toBeNull();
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

    expect(getMessage(schema, validated)).toBeUndefined();
    expect((await getCheck(schema))(checked)).toBe(true);
    expect(validated.plugins[0]).toBeNull();
    expect(checked.plugins[0]).toBeNull();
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

    expect(options.list[0]).toBeUndefined();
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

    expect(getMessage(schema, { list: [undefined] })).toContain(
      "configuration.list[0] should be one of these:",
    );
    expect((await getCheck(schema))({ list: [undefined] })).toBe(false);
  });

  it("should read package.json and schemas with a byte order mark", async () => {
    write("package.json", `\uFEFF${JSON.stringify({ type: "module" })}`);

    const schemaPath = write(
      "options.json",
      `\uFEFF${JSON.stringify({ type: "string" })}`,
    );
    const result = await runCli(["precompile", schemaPath]);

    expect(result).toEqual({ exitCode: 0, error: [] });
    expect(fs.readFileSync(path.join(dir, "options.check.js"), "utf8")).toMatch(
      /export default/,
    );
    expect(parseJson("\uFEFF[1]")).toEqual([1]);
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

    expect(result).toEqual({ exitCode: 0, error: [] });

    const check = loadFile(path.join(dir, "options.check.js"));

    expect(check({ name: "a" })).toBe(true);
    expect(check({ name: 1 })).toBe(false);
    // The URL is made relative again, the code is the same on every machine
    expect(
      fs.readFileSync(path.join(dir, "options.check.js"), "utf8"),
    ).not.toMatch(/file:/);
  });

  it("should keep an absolute $id", async () => {
    const schemaPath = write(
      "options.json",
      JSON.stringify({
        $id: "https://example.com/options.json",
        type: "string",
      }),
    );

    expect(await runCli(["precompile", schemaPath])).toEqual({
      exitCode: 0,
      error: [],
    });
    expect(
      fs.readFileSync(path.join(dir, "options.check.js"), "utf8"),
    ).toContain("https://example.com/options.json");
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

    expect(check({ a: "a", b: 1, d: true })).toBe(true);
    expect(check({ a: 1 })).toBe(false);
    expect(check({ b: 1.5 })).toBe(false);
    expect(check({ d: 1 })).toBe(false);
    expect(code).not.toMatch(/Dropped|Unused/);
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

    expect(check({ a: "a" })).toBe(true);
    expect(check({ a: 1 })).toBe(false);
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

    expect(await runCli(["precompile", schemaPath])).toEqual({
      exitCode: 0,
      error: [],
    });

    const check = loadFile(path.join(dir, "options.check.js"));

    expect(check({ a: "a", b: 1, c: true })).toBe(true);
    expect(check({ a: 1 })).toBe(false);
    expect(check({ b: "a" })).toBe(false);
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

    expect(check({ a: "a" })).toBe(true);
    expect(check({ a: 1 })).toBe(false);
    expect(code).not.toMatch(/Dropped/);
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

    expect(await runCli(["precompile", schemaPath])).toEqual({
      exitCode: 0,
      error: [],
    });

    const check = loadFile(path.join(dir, "options.check.js"));

    expect(check({ a: "a" })).toBe(true);
    expect(check({ a: 1 })).toBe(false);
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

        expect(await runCli(["precompile", schemaPath])).toEqual({
          exitCode: 0,
          error: [],
        });

        const check = loadFile(path.join(dir, 'we"ird/opt"ions.check.js'));

        expect(check({ name: ["a", ["b"]] })).toBe(true);
        expect(check({ name: 1 })).toBe(false);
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

    expect(new ValidationError([], schema).getSchemaPart("#item")).toBe(
      schema.definitions.Item,
    );
    expect(getMessage(schema, 1)).toContain("object { a?: string, … }");
  });

  it("should keep the leading slash of a relative $id", () => {
    const schema = {
      $id: "/options.json",
      type: "object",
      required: ["a"],
      properties: { a: { $id: "#value", $ref: "#/definitions/value" } },
      definitions: { value: { type: "string" } },
    };

    expect(
      new ValidationError([], schema).getSchemaPart(
        "#/definitions/value",
        schema.properties.a,
      ),
    ).toBe(schema.definitions.value);
    expect(getMessage(schema, {})).toContain(
      "configuration misses the property 'a'. Should be:\n   string",
    );
  });

  it("should keep a relative $id when the base cannot be resolved against", () => {
    const schema = {
      $id: "http://[invalid",
      definitions: { Item: { $id: "item.json", type: "string" } },
    };

    expect(new ValidationError([], schema).getSchemaPart("item.json")).toBe(
      schema.definitions.Item,
    );
  });

  it("should show a boolean schema of a missing required property", () => {
    expect(
      getMessage(
        { type: "object", required: ["x"], properties: { x: true } },
        {},
      ),
    ).toContain("configuration misses the property 'x'. Should be:\n   true");
  });
});
