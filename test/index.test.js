import assert from "assert";
import { describe, it } from "node:test";
import webpackSchema from "webpack/schemas/WebpackOptions.json";

import { validate } from "../src";

import schema from "./fixtures/schema.json";
import { copy, getCheck } from "./helpers/precompiled";

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

describe("validation", () => {
  /**
   * @param {string} name name
   * @param {Record<string, EXPECTED_ANY>} config config
   * @param {({ name: string })=} options options
   * @param {Record<string, EXPECTED_ANY>} testSchema test schema
   */
  function createSuccessTestCase(
    name,
    config,
    options = {},
    testSchema = schema,
  ) {
    it(`should pass validation for ${name}`, () => {
      let error;

      try {
        validate(testSchema, config, options.name);
      } catch (err) {
        if (err.name !== "ValidationError") {
          throw err;
        }

        error = err;
      }

      assert.strictEqual(error, undefined);
    });

    it(`should pass the precompiled check for ${name}`, async () => {
      const check = await getCheck(testSchema);
      const checked = copy(config);
      const validated = copy(config);

      assert.strictEqual(check(checked), true);

      validate(testSchema, validated, options.name);

      // `undefinedAsNull` sets the value the same way in both
      assert.deepStrictEqual(checked, validated);
    });
  }

  /**
   * @param {string} name name
   * @param {Record<string, EXPECTED_ANY>} config config
   * @param {(message: string, t: import("node:test").TestContext) => void} fn fn
   * @param {{ baseDataPath?: string }} configuration configuration
   */
  function createFailedTestCase(name, config, fn, configuration = {}) {
    it(`should fail validation for ${name}`, (t) => {
      t.assert.throws(
        () => validate(schema, config, configuration),
        (error) => {
          t.assert.strictEqual(error.name, "ValidationError");
          t.assert.match(
            error.message,
            new RegExp(
              `^Invalid ${configuration.baseDataPath || "configuration"} object`,
            ),
          );

          fn(error.message, t);

          return true;
        },
      );
    });

    it(`should fail the precompiled check for ${name}`, async () => {
      const check = await getCheck(schema);

      assert.strictEqual(check(copy(config)), false);
    });
  }

  createSuccessTestCase("empty array", {
    arrayType: [],
  });

  createSuccessTestCase("non empty array", {
    arrayType2: ["1", 2, true],
  });

  createSuccessTestCase("only additional items", {
    onlyAdditionalItems: ["1", 2, true],
  });

  createSuccessTestCase("boolean type", {
    booleanType: true,
  });

  createSuccessTestCase("number keywords without number type", {
    numberWithoutType: true,
  });

  createSuccessTestCase("number keywords without number type #2", {
    numberWithoutType: 25,
  });

  createSuccessTestCase("number keywords without number type #3", {
    numberWithoutType2: true,
  });

  createSuccessTestCase("number keywords without number type #4", {
    numberWithoutType2: 20,
  });

  createSuccessTestCase("string keywords without string type", {
    stringWithoutType: true,
  });

  createSuccessTestCase("string keywords without string type", {
    stringWithoutType: 127,
  });

  createSuccessTestCase("string keywords without string type #2", {
    stringWithoutType: "127.0.0.1",
  });

  createSuccessTestCase("array keywords without array type", {
    arrayWithoutType: true,
  });

  createSuccessTestCase("array keywords without array type #2", {
    arrayWithoutType: [1, "test", true, false],
  });

  createSuccessTestCase("array keywords without array type #3", {
    arrayWithoutType: "string",
  });

  createSuccessTestCase("object with required and properties", {
    justAnObject: { foo: "test", bar: 4, qwerty: "qwerty" },
  });

  createSuccessTestCase("object with patternRequired", {
    objectTest4: { fao: true, fbo: true, c: true },
  });

  createSuccessTestCase("array with items with true", {
    itemsTrue: [1, 2, 3, "test"],
  });

  createSuccessTestCase("empty const", {
    emptyConst: "",
  });

  createSuccessTestCase("ref inside object inside allOf", {
    refAndAnyOf: { foo: [/test/] },
  });

  createSuccessTestCase("additionalProperties inside oneOf", {
    additionalPropertiesInsideOneOf: { foo: 100 },
  });

  createSuccessTestCase("additionalProperties inside oneOf #2", {
    additionalPropertiesInsideOneOf2: { foo: 100, bar: "baz" },
  });

  createSuccessTestCase("single item in contains", {
    singleContainsItems: [1, "test", true],
  });

  createSuccessTestCase("array with contains", {
    arrayKeyword17: [/test/, 1, "test", true],
  });

  createSuccessTestCase("const", {
    constKeyword: "foo",
  });

  createSuccessTestCase("const #2", {
    constKeyword2: ["foo", "bar"],
  });

  createSuccessTestCase("const with array notation", {
    constWithArrayNotation: [1, 2, 3],
  });

  createSuccessTestCase("const with object notation", {
    constWithObjectNotation: { foo: "bar", baz: 123 },
  });

  createSuccessTestCase("items and additionalItems", {
    additionalItemsWithoutType: [1, 2, 3, 4, 5],
  });

  createSuccessTestCase("items and additionalItems #2", {
    additionalItemsWithoutType2: [
      1,
      true,
      /test/,
      "string",
      [1, 2, 3],
      { foo: "bar" },
      null,
    ],
  });

  createSuccessTestCase("items and additionalItems #3", {
    additionalItemsWithoutType3: ["string", "other-string", 1, true, 2, false],
  });

  createSuccessTestCase("contains and additionalItems", {
    containsAndAdditionalItems: [/test/, true, "string"],
  });

  createSuccessTestCase("contains and additionalItems", {
    containsAndAdditionalItems: [/test/, 1, "string"],
  });

  createSuccessTestCase("contains inside items", {
    containsInsideItem: [1, "test", true, /test/],
  });

  createSuccessTestCase("contains inside items #2", {
    containsInsideItem: ["test", "test", "test"],
  });

  createSuccessTestCase("contains inside items #3", {
    containsInsideItem: [["test", 1], "1", /test/],
  });

  createSuccessTestCase("contains inside items #3", {
    containsInsideItem: [[1, "test"], "1", /test/],
  });

  createSuccessTestCase("object without properties", {
    emptyObject: {},
  });

  createSuccessTestCase("non empty object", {
    nonEmptyObject: { bar: 123 },
  });

  createSuccessTestCase("non empty object #2", {
    nonEmptyObject: {},
  });

  createSuccessTestCase("non empty object #3", {
    nonEmptyObject2: { foo: "test" },
  });

  createSuccessTestCase("oneOf", {
    optimization: {
      runtimeChunk: {
        name: "fef",
      },
    },
  });

  createSuccessTestCase("not array", {
    notArray: 1,
  });

  createSuccessTestCase("no type like number with minimum", {
    noTypeLikeNumberMinimum: 6,
  });

  createSuccessTestCase("no type like number with minimum", {
    noTypeLikeNumberMinimum: true,
  });

  createSuccessTestCase("no type like number with maximum", {
    noTypeLikeNumberMaximum: 4,
  });

  createSuccessTestCase("no type like number with maximum", {
    noTypeLikeNumberMaximum: true,
  });

  createSuccessTestCase("no type like number with minimum", {
    noTypeLikeNumberExclusiveMinimum: 6,
  });

  createSuccessTestCase("no type like number with minimum", {
    noTypeLikeNumberExclusiveMinimum: true,
  });

  createSuccessTestCase("no type like number with maximum", {
    noTypeLikeNumberExclusiveMaximum: 4,
  });

  createSuccessTestCase("no type like number with maximum", {
    noTypeLikeNumberExclusiveMaximum: true,
  });

  createSuccessTestCase("no type like number with multipleOf", {
    noTypeLikeNumberMultipleOf: true,
  });

  createSuccessTestCase("no type like string with pattern", {
    noTypeLikeStringPattern: 1,
  });

  createSuccessTestCase("no type like string with pattern #2", {
    noTypeLikeStringPattern: "a",
  });

  createSuccessTestCase("no type like string with MinLength equals 1", {
    noTypeLikeStringMinLength1: 1,
  });

  createSuccessTestCase("no type like array with additionalItems", {
    noTypeLikeArrayAdditionalItems: true,
  });

  createSuccessTestCase("absolutePath", {
    testAbsolutePath: "/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #1", {
    testAbsolutePath: "c:\\directory\\deep\\tree",
  });

  createSuccessTestCase("absolutePath #2", {
    testAbsolutePath: "C:\\directory\\deep\\tree",
  });

  createSuccessTestCase("absolutePath #3", {
    testAbsolutePath: "C:/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #4", {
    testAbsolutePath: "\\\\server\\directory\\deep\\tree",
  });

  createSuccessTestCase("absolutePath #5", {
    testAbsolutePath: "//server/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #6", {
    testAbsolutePath: "file:///Users/username/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #7", {
    testAbsolutePath: "file:///C:/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #8", {
    testAbsolutePath: "file:/Users/username/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #9", {
    testAbsolutePath: "file:/C:/directory/deep/tree",
  });

  createSuccessTestCase("absolutePath #10", {
    testAbsolutePath: "FILE:///Users/username/directory/deep/tree",
  });

  createSuccessTestCase("formatExclusiveMinimum as boolean flag", {
    formatExclusiveMinimumKeyword1: "2016-02-07",
  });

  createSuccessTestCase("formatExclusiveMaximum as boolean flag", {
    formatExclusiveMaximumKeyword1: "2016-02-05",
  });

  createSuccessTestCase("formatExclusiveMaximum as false boolean flag", {
    formatExclusiveMaximumKeyword2: "2016-02-06",
  });

  createSuccessTestCase("formatExclusiveMinimum flag without formatMinimum", {
    formatExclusiveMinimumKeyword2: "2016-02-06",
  });

  createSuccessTestCase("formatExclusiveMaximum flag with $data limit", {
    dollarDataFormatExclusiveFlag: {
      date: "2016-02-06",
      max: "2016-02-07",
    },
  });

  createSuccessTestCase(
    "formatExclusiveMaximum flag with missing $data limit",
    {
      dollarDataFormatExclusiveFlag: {
        date: "2016-02-07",
      },
    },
  );

  createSuccessTestCase("formatExclusiveMaximum flag with $data format", {
    dollarDataFormatWithExclusiveFlag: {
      format: "date",
      value: "2016-02-06",
    },
  });

  createSuccessTestCase("$data", {
    dollarData: {
      smaller: 5,
      larger: 7,
    },
  });

  createSuccessTestCase("enum with undefinedAsNull", {
    enumKeywordAndUndefined: undefined,
  });

  createSuccessTestCase("enum with undefinedAsNull #2", {
    enumKeywordAndUndefined: 0,
  });

  createSuccessTestCase("array with enum and undefinedAsNull", {
    arrayStringAndEnum: ["a", "b", "c"],
  });

  createSuccessTestCase("array with enum and undefinedAsNull #2", {
    arrayStringAndEnum: [undefined, false, undefined, 0, "test", undefined],
  });

  createSuccessTestCase("array with enum and undefinedAsNull #3", {
    arrayStringAndEnum: [undefined, null, false, 0, ""],
  });

  createSuccessTestCase("string and undefinedAsNull #3", {
    stringTypeAndUndefinedAsNull: "test",
  });

  // The "name" option
  createFailedTestCase(
    "webpack name",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Webpack",
    },
  );

  createFailedTestCase(
    "css-loader name",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "CSS Loader",
    },
  );

  createFailedTestCase(
    "terser-webpack-plugin name",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Terser Plugin",
    },
  );

  // The "dataPath" option
  createFailedTestCase(
    "configuration dataPath",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Webpack",
      baseDataPath: "configuration",
    },
  );

  createFailedTestCase(
    "configuration dataPath #1",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "MyPlugin",
      baseDataPath: "options",
    },
  );

  // The "postFormatter" option
  createFailedTestCase(
    "postFormatter",
    {
      debug: true,
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Webpack",
      baseDataPath: "configuration",
      postFormatter: (formattedError, error) => {
        if (
          error.keyword === "additionalProperties" &&
          !error.dataPath &&
          error.params.additionalProperty === "debug"
        ) {
          return (
            `${formattedError}\n` +
            "The 'debug' property was removed in webpack 2.0.0.\n" +
            "Loaders should be updated to allow passing this option via loader options in module.rules.\n" +
            "Until loaders are updated one can use the LoaderOptionsPlugin to switch loaders into debug mode:\n" +
            "plugins: [\n" +
            "  new webpack.LoaderOptionsPlugin({\n" +
            "    debug: true\n" +
            "  })\n" +
            "]"
          );
        }

        return formattedError;
      },
    },
  );

  createFailedTestCase(
    "postFormatter #1",
    {
      minify: true,
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Webpack",
      baseDataPath: "configuration",
      postFormatter: (formattedError, error) => {
        if (
          error.keyword === "additionalProperties" &&
          !error.dataPath &&
          error.params.additionalProperty
        ) {
          return (
            `${formattedError}\n` +
            "For typos: please correct them.\n" +
            "For loader options: webpack >= v2.0.0 no longer allows custom properties in configuration.\n" +
            "  Loaders should be updated to allow passing options via loader options in module.rules.\n" +
            "  Until loaders are updated one can use the LoaderOptionsPlugin to pass these options to the loader:\n" +
            "  plugins: [\n" +
            "    new webpack.LoaderOptionsPlugin({\n" +
            "      // test: /\\.xxx$/, // may apply this only for some modules\n" +
            "      options: {\n" +
            `        ${error.params.additionalProperty}: …\n` +
            "      }\n" +
            "    })\n" +
            "  ]"
          );
        }

        return formattedError;
      },
    },
  );

  createFailedTestCase(
    "postFormatter #2",
    {
      entry: "foo.js",
      output: {
        filename: "/bar",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
    {
      name: "Webpack",
      baseDataPath: "configuration",
      postFormatter: (formattedError, error) => {
        if (
          error.children &&
          error.children.some(
            (child) =>
              child.keyword === "absolutePath" &&
              child.instancePath === "/output/filename",
          )
        ) {
          return (
            `${formattedError}\n` +
            "Please use output.path to specify absolute path and output.filename for the file name."
          );
        }

        return formattedError;
      },
    },
  );

  createFailedTestCase("undefined configuration", undefined, (msg, t) =>
    t.assert.snapshot(msg),
  );

  createFailedTestCase("null configuration", null, (msg, t) =>
    t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty entry string",
    {
      entry: "",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty entry bundle array",
    {
      entry: {
        bundle: [],
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "invalid instanceof",
    {
      entry: "a",
      module: {
        wrappedContextRegExp: 1337,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "invalid minimum",
    {
      entry: "a",
      parallelism: 0,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "repeated value",
    {
      entry: ["abc", "def", "abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple errors",
    {
      entry: [/a/],
      output: {
        filename: /a/,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple configurations",
    [
      {
        entry: [/a/],
      },
      {
        entry: "a",
        output: {
          filename: /a/,
        },
      },
    ],
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "deep error",
    {
      entry: "a",
      module: {
        rules: [
          {
            oneOf: [
              {
                test: "/a",
                passer: {
                  amd: false,
                },
              },
            ],
          },
        ],
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additional key on root",
    {
      entry: "a",
      postcss: () => {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "enum",
    {
      entry: "a",
      devtool: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  // Require for integration with webpack
  createFailedTestCase(
    "! in path",
    {
      entry: "foo.js",
      output: {
        path: "/somepath/!test",
        filename: "bar",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "relative path",
    {
      entry: "foo.js",
      output: {
        filename: "/bar",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path",
    {
      entry: "foo.js",
      output: {
        filename: "bar",
      },
      context: "baz",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "missing stats option",
    {
      entry: "foo.js",
      stats: {
        foobar: true,
      },
    },
    (msg, t) => {
      t.assert.snapshot(
        msg
          .replace(/object \{ .* \}/g, "object {...}")
          .replace(/"none" \| .+/g, '"none" | ...'),
      );
    },
  );

  createFailedTestCase(
    "invalid plugin provided: bool",
    {
      entry: "foo.js",
      plugins: [false],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "invalid plugin provided: array",
    {
      entry: "foo.js",
      plugins: [[]],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "invalid plugin provided: string",
    {
      entry: "foo.js",
      plugins: ["abc123"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "Invalid plugin provided: int",
    {
      entry: "foo.js",
      plugins: [12],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "Invalid plugin provided: object without apply function",
    {
      entry: "foo.js",
      plugins: [{}],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "invalid mode",
    {
      mode: "protuction",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "min length",
    {
      minLengthTwo: "1",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "min properties",
    {
      entry: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer type",
    {
      integerType: "type",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "null type",
    {
      nullType: "type",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "boolean type",
    {
      bail: "true",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object type",
    {
      devServer: [],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array type",
    {
      dependencies: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "number type",
    {
      parallelism: "1",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object in object with anyOf",
    {
      allOfRef: { alias: 123 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "non empty string in object with anyOf",
    {
      allOfRef: { aliasFields: 123 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "boolean and object in object with anyOf",
    {
      allOfRef: { unsafeCache: [] },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "boolean and number in object with anyOf",
    {
      watchOptions: { poll: "1" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer and null in object with anyOf",
    {
      customObject: { anyOfKeyword: "1" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxLength",
    {
      customObject: { maxLength: "11111" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxItems",
    {
      customObject: { maxItems: ["1", "2", "3", "4"] },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties",
    {
      customObject: {
        maxProperties: { one: "one", two: "two", three: "three", four: "four" },
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "minimum",
    {
      customObject: { minimumKeyword: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maximum",
    {
      customObject: { maximumKeyword: 11111 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multipleOf",
    {
      customObject: { multipleOfKeyword: 11111 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "pattern",
    {
      customObject: { patternKeyword: "def" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format",
    {
      customObject: { formatKeyword: "def" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains",
    {
      customObject: { containsKeyword: ["def"] },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains #1",
    {
      multipleContains2: [/test/],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf #1",
    {
      entry: { foo: () => [] },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf #2",
    {
      optimization: {
        runtimeChunk: {
          name: /fef/,
        },
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf #3",
    {
      optimization: {
        runtimeChunk: (name) => name,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "allOf",
    {
      objectType: { objectProperty: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "anyOf",
    {
      anyOfKeyword: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array without items",
    {
      nestedArrayWithoutItems: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object without items",
    {
      nestedObjectWithoutItems: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple types in array",
    {
      arrayType2: ["1", 2, true, /test/],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple types",
    {
      multipleTypes: /test/,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "zero max items",
    {
      zeroMaxItems: [1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple types in contains",
    {
      multipleContains: [/test/],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "exclusiveMinimum",
    {
      exclusiveMinimumKeyword: 4.5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "exclusiveMaximum",
    {
      exclusiveMaximumKeyword: 5.5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "uniqueItems",
    {
      uniqueItemsKeyword: [1, 2, 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "minProperties",
    {
      minPropertiesKeyword: { foo: "bar" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties",
    {
      maxPropertiesKeyword: { foo: "bar", bar: "foo", foobaz: "foobaz" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "required",
    {
      requiredKeyword: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "required #2",
    {
      requiredKeyword: { b: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "required with additionalProperties",
    {
      requiredKeywordWithAdditionalProperties: { b: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "enum",
    {
      enumKeyword: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatMinimum",
    {
      formatMinimumKeyword: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatMaximum",
    {
      formatMaximumKeyword: "2016-02-07",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMinimum",
    {
      formatExclusiveMinimumKeyword: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMinimumKeyword #2",
    {
      formatExclusiveMinimumKeyword: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMinimumKeyword #3",
    {
      formatExclusiveMinimumKeyword: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum",
    {
      formatExclusiveMaximumKeyword: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum #2",
    {
      formatExclusiveMaximumKeyword: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum #3",
    {
      formatExclusiveMaximumKeyword: "2016-02-07",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMinimum as boolean flag",
    {
      formatExclusiveMinimumKeyword1: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMinimum as boolean flag #2",
    {
      formatExclusiveMinimumKeyword1: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum as boolean flag",
    {
      formatExclusiveMaximumKeyword1: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum as boolean flag #2",
    {
      formatExclusiveMaximumKeyword1: "2016-02-07",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format and formatMinimum and formatMaximum and formatExclusiveMaximum",
    {
      formatMinMaxExclusiveMinKeyword: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format and formatMinimum and formatMaximum and formatExclusiveMaximum",
    {
      formatMinMaxExclusiveMaxKeyword: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "minItems Keyword",
    {
      minItemsKeyword: ["1"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxItems Keyword",
    {
      maxItemsKeyword: ["1", "2", "3", "4"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "items",
    {
      itemsKeyword: ["1"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "items",
    {
      itemsKeyword2: [true],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalItems",
    {
      additionalItemsKeyword: [1, "abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalItems #2",
    {
      additionalItemsKeyword2: ["abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalItems #3",
    {
      additionalItemsKeyword3: ["abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalItems #4",
    {
      additionalItemsKeyword4: [1, 1, "foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "properties",
    {
      propertiesKeyword: { foo: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternProperties",
    {
      patternPropertiesKeyword: { foo: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternProperties #1",
    {
      patternPropertiesKeyword2: { b: "t" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with only number",
    {
      arrayWithOnlyNumber: ["foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "only required",
    {
      onlyRequired: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "dependencies",
    {
      dependenciesKeyword: { foo: 1, bar: 2 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "dependencies #2",
    {
      dependenciesKeyword2: { foo: 1, bar: "2" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternRequired",
    {
      patternRequiredKeyword: { bar: 2 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternRequired #2",
    {
      patternRequiredKeyword2: { foo: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "only properties",
    {
      onlyProperties: { foo: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "only properties #2",
    {
      onlyProperties2: { foo: "a", bar: 2, break: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "only items",
    {
      onlyItems: [1, "abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "only items #2",
    {
      onlyItems2: ["abc", 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties",
    {
      additionalPropertiesKeyword: { a: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties #2",
    {
      additionalPropertiesKeyword: { foo: 1, baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties #3",
    {
      additionalPropertiesKeyword: { foo: "1", baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties #4",
    {
      additionalPropertiesKeyword2: { a: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties #5",
    {
      additionalPropertiesKeyword2: { foo: 1, baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties #6",
    {
      additionalPropertiesKeyword2: { foo: 1, bar: "3" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "propertyNames",
    {
      propertyNamesKeyword: { foo: "any value" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "constKeyword",
    {
      constKeyword: "bar",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "constKeyword #2",
    {
      constKeyword2: "baz",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else",
    {
      ifThenElseKeyword: { power: 10000 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else #2",
    {
      ifThenElseKeyword: { power: 10000, confidence: true },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else #3",
    {
      ifThenElseKeyword: { power: 1000 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else #4",
    {
      ifThenElseKeyword2: 11,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else #5",
    {
      ifThenElseKeyword2: 2000,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "if/then/else #6",
    {
      ifThenElseKeyword2: 0,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string",
    {
      stringKeyword: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string #1",
    {
      stringKeyword: "abc",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string with link",
    {
      stringKeywordWithLink: "abc",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array",
    {
      arrayKeyword: "abc",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #1",
    {
      arrayKeyword: ["abc"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #2",
    {
      arrayKeyword: [1, "string", 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #3",
    {
      arrayKeyword: [1, "string", "1", "other", "foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #4",
    {
      arrayKeyword2: [1, "1", 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #5",
    {
      arrayKeyword2: [1, 2, true, false],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #4",
    {
      arrayKeyword3: ["1", "2", "3"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #5",
    {
      arrayKeyword3: [1, "1", 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #6",
    {
      arrayKeyword3: [1, 2, true, false],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #7",
    {
      arrayKeyword4: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #8",
    {
      arrayKeyword5: [1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #9",
    {
      arrayKeyword6: [1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #10",
    {
      arrayKeyword6: ["true", "1"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #11",
    {
      arrayKeyword6: [true, "1"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #12",
    {
      arrayKeyword7: ["test", 1, /test/],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #13",
    {
      arrayKeyword8: ["test", 1, "test", true],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #14",
    {
      arrayKeyword8: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #15",
    {
      arrayKeyword9: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #16",
    {
      arrayKeyword10: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #17",
    {
      arrayKeyword11: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #18",
    {
      arrayKeyword12: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #19",
    {
      arrayKeyword13: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #20",
    {
      arrayKeyword14: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #21",
    {
      arrayKeyword15: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #22",
    {
      arrayKeyword16: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #23",
    {
      arrayKeyword17: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #24",
    {
      arrayKeyword17: [1, /test/, () => {}],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #25",
    {
      arrayKeyword18: [1, 2, 3],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array #26",
    {
      arrayKeyword19: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "recursion",
    {
      recursion: { person: { name: "Foo", children: {} } },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "extending",
    {
      extending: {
        // eslint-disable-next-line camelcase
        shipping_address: {
          // eslint-disable-next-line camelcase
          street_address: "1600 Pennsylvania Avenue NW",
          city: "Washington",
          state: "DC",
        },
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "module",
    {
      module: { rules: [{ compiler: true }] },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with string items and minLength",
    {
      longString: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer equals to 5",
    {
      integerEqualsTo5: 6,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with minimum",
    {
      integerWithMinimum: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with minimum and maximum",
    {
      integerWithMinimum: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with exclusive minimum",
    {
      integerWithExclusiveMinimum: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with exclusive minimum",
    {
      integerWithExclusiveMinimum: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with exclusive maximum",
    {
      integerWithExclusiveMaximum: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with exclusive maximum",
    {
      integerWithExclusiveMaximum: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "number with minimum and maximum",
    {
      numberWithMinimum: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multipleOf with minimum and maximum",
    {
      multipleOfProp: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string with minLength, maxLength and pattern",
    {
      stringWithMinAndMaxLength: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string with minLength and maxLength",
    {
      stringWithMinAndMaxLength: "def",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format, formatMaximum and formatExclusiveMaximum",
    {
      strictFormat: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format, formatMaximum and formatExclusiveMaximum #2",
    {
      strictFormat: "2016-02-07",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format, formatMinimum and formatExclusiveMinimum",
    {
      strictFormat2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format, formatMinimum and formatExclusiveMinimum #2",
    {
      strictFormat2: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "uniqueItems",
    {
      uniqueItemsProp: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "uniqueItems #2",
    {
      uniqueItemsProp: [1, 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties and minProperties",
    {
      maxPropertiesAndMinProperties: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties and minProperties #2",
    {
      maxPropertiesAndMinProperties: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties and minProperties #3",
    {
      maxPropertiesAndMinProperties: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object",
    {
      objectTest: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #2",
    {
      objectTest2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #3",
    {
      objectTest3: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #4",
    {
      objectTest4: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #5",
    {
      objectTest4: { foo: "test", b: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #6",
    {
      objectTest5: {
        "foo@gmail.com.com": 1,
        "foo1@bar.com": 1,
        "foo@bar.com": 1,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #7",
    {
      objectTest5: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #8",
    {
      objectTest6: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #9",
    {
      objectTest7: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #9",
    {
      objectTest8: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #10",
    {
      objectTest7: { baz: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #11",
    {
      objectTest9: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object #12",
    {
      objectTest9: { foo: "test", baz: "test", bar: 1 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string with empty pattern",
    {
      stringWithEmptyPattern: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array keywords without array type",
    {
      likeArray: ["test"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with empty items, empty additionalItems, empty contains",
    {
      arrayWithEmptyItemsAndEmptyAdditionalItemsAndEmptyContains: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalItems with false",
    {
      additionalItemsFalse: [1, 1, "foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "required without object type",
    {
      requiredWithoutType: { b: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "dependencies without object type",
    {
      dependenciesWithoutType: { foo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "propertyNames without object type",
    {
      propertyNamesWithoutType: { foo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternRequired without object type",
    {
      patternRequiredWithoutType: { boo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties without object type",
    {
      additionalPropertiesWithoutType: { boo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxProperties without object type",
    {
      maxPropertiesWithoutType: { boo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with required and properties",
    {
      justAnObject: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with absolutePath item",
    {
      arrayWithAbsolutePath: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "allOf",
    {
      allOfKeyword: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "allOf #1",
    {
      allOfKeyword: 4.5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "allOf #2",
    {
      allOfKeyword: 5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf with description",
    {
      oneOfnumberAndDescriptionAndArray: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "number and description",
    {
      numberAndDescription: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "const with description",
    {
      constWithDescription: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with items with true",
    {
      itemsTrue: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty const",
    {
      emptyConst: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "one const",
    {
      oneConst: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "const with empty string",
    {
      constWithEmptyString: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "ref inside object inside allOf",
    {
      refAndAnyOf: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties inside oneOf",
    {
      additionalPropertiesInsideOneOf: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties inside oneOf #2",
    {
      additionalPropertiesInsideOneOf: { foo: 100, bar: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "additionalProperties inside oneOf #3",
    {
      additionalPropertiesInsideOneOf2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "single item in contains",
    {
      singleContainsItems: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with dependencies",
    {
      objectWithPropertyDependency: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with dependencies #2",
    {
      objectWithPropertyDependency2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with dependencies #3",
    {
      objectWithPropertyDependency3: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with dependencies #4",
    {
      objectWithPropertyDependency4: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf with if",
    {
      oneOfWithIf: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "const with array notation",
    {
      constWithArrayNotation: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "const with object notation",
    {
      constWithObjectNotation: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "items and additionalItems",
    {
      additionalItemsWithoutType: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "items and additionalItems #2",
    {
      additionalItemsWithoutType2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "items and additionalItems #3",
    {
      additionalItemsWithoutType3: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains and additionalItems",
    {
      containsAndAdditionalItems: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains and additionalItems #2",
    {
      containsAndAdditionalItems: [/test/, "string"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains inside items",
    {
      containsInsideItem: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "contains inside items #2",
    {
      containsInsideItem: [["test"], "1", /test/],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty object",
    {
      emptyObject: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty object #2",
    {
      emptyObject: { a: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "non empty object",
    {
      nonEmptyObject: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "non empty object #2",
    {
      nonEmptyObject2: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "holey array",
    [
      {
        mode: "production",
      }, // eslint-disable-next-line no-sparse-arrays
      ,
      {
        mode: "development",
      },
    ],
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "missing cache group name",
    {
      optimization: {
        splitChunks: {
          cacheGroups: {
            test: /abc/,
          },
        },
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not enum",
    {
      notEnum: 2,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not const",
    {
      notConst: "foo",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not number",
    {
      notNumber: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not integer",
    {
      notNumber: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not string",
    {
      notString: "test",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not boolean",
    {
      notBoolean: true,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not array",
    {
      notArray: [1, 2, 3],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not object",
    {
      notObject: { foo: "test" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not null",
    {
      notNull: null,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not not null",
    {
      notNotNull: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not not not null",
    {
      NotNotNotNull: null,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not not not null",
    {
      notMultipleTypes: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not array less than 3 items",
    {
      notMaxItemsArray: [1, 2],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like number with minimum",
    {
      noTypeLikeNumberMinimum: 4,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like number with maximum",
    {
      noTypeLikeNumberMaximum: 6,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like number with exclusive minimum",
    {
      noTypeLikeNumberExclusiveMinimum: 4,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like number with exclusive maximum",
    {
      noTypeLikeNumberExclusiveMaximum: 6,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "minimum with type number",
    {
      minimumWithTypeNumber: 4,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maximum with type number",
    {
      maximumWithTypeNumber: 6,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "exclusive minimum with type number",
    {
      exclusiveMinimumWithTypeNumber: 4,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "exclusive maximum with type number",
    {
      exclusiveMaximumWithTypeNumber: 6,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like number with multipleOf",
    {
      noTypeLikeNumberMultipleOf: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multipleOf with type number",
    {
      multipleOfWithNumberType: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with minLength",
    {
      noTypeLikeStringMinLength: "a",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with maxLength",
    {
      noTypeLikeStringMaxLength: "aaa",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "minLength with type string",
    {
      stringWithMinLength: "a",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "maxLength with type string",
    {
      stringWithMaxLength: "aaa",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with pattern",
    {
      noTypeLikeStringPattern: "def",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "pattern with type string",
    {
      patternWithStringType: "def",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with format",
    {
      noTypeLikeStringFormat: "abc",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "format with type string",
    {
      stringWithFormat: "abc",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with formatMaximum",
    {
      noTypeLikeStringFormatMaximum: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatMaximum with type string",
    {
      stringWithFormatMaximum: "2016-02-06",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "multiple instanceof ",
    {
      multipleInstanceof: "test",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object with patternRequired",
    {
      noTypeLikeObjectPatternRequired: { bar: 2 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "patternRequired with type object",
    {
      objectWithPatternRequired: { bar: 2 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like string with minLength equals 1",
    {
      noTypeLikeStringMinLength1: "",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with minItems equals 1",
    {
      noTypeLikeArrayMinItems1: [],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with minItems",
    {
      noTypeLikeArrayMinItems: [],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with minItems",
    {
      arrayWithMinItems: [],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with minItems",
    {
      noTypeMinProperties: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with minItems",
    {
      noTypeMinProperties1: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with minItems",
    {
      objectMinProperties: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with maxItems",
    {
      noTypeLikeArrayMaxItems: [1, 2, 3, 4],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with maxItems",
    {
      arrayMaxItems: [1, 2, 3, 4],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object with maxProperties",
    {
      noTypeLikeObjectMaxProperties: { a: 1, b: 2, c: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with maxProperties",
    {
      objectMaxProperties: { a: 1, b: 2, c: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object with maxProperties",
    {
      noTypeLikeArrayUniqueItems: [1, 2, 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object with maxProperties",
    {
      arrayWithUniqueItems: [1, 2, 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with additionalItems",
    {
      noTypeLikeArrayAdditionalItems: [1, 1, "foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with additionalItems",
    {
      arrayWithAdditionalItems: [1, 1, "foo"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like array with contains",
    {
      noTypeLikeArrayContains: ["foo", "bar"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with contains",
    {
      arrayWithContains: ["foo", "bar"],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "anyOf with item without type",
    {
      anyOfNoTypeInItem: 4.5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "oneOf with item without type",
    {
      oneOfNoTypeInItem: 4.5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object propertyNames",
    {
      noTypeLikeObjectPropertyNames: { foo: "any value" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object dependencies",
    {
      objectPropertyNames: { foo: "any value" },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object dependencies",
    {
      noTypeLikeObjectDependencies: { foo: 1, baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "object dependencies",
    {
      objectWithDependencies: { foo: 1, baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object additionalProperties",
    {
      noTypeLikeObjectAdditionalProperties: { foo: 1, baz: 3 },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "no type like object required",
    {
      noTypeLikeObjectRequired: {},
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "$data",
    {
      dollarData: {
        smaller: 5,
        larger: 4,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum flag with $data limit",
    {
      dollarDataFormatExclusiveFlag: {
        date: "2016-02-07",
        max: "2016-02-07",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum flag with invalid $data limit",
    {
      dollarDataFormatExclusiveFlag: {
        date: "2016-02-07",
        max: null,
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum flag with $data format",
    {
      dollarDataFormatWithExclusiveFlag: {
        format: "date",
        value: "2016-02-07",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum as false boolean flag",
    {
      formatExclusiveMaximumKeyword2: "2016-02-07",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "$data #2",
    {
      dollarData2: {
        "date-time": "1",
        email: "joe.bloggs@example.com",
      },
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "enum nested",
    {
      enumNested: "string",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path",
    {
      testAbsolutePath: "bar",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #1",
    {
      testAbsolutePath: "bar\\\\baz",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #2",
    {
      testAbsolutePath: "bar/baz",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #3",
    {
      testAbsolutePath: ".",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #4",
    {
      testAbsolutePath: "..",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #5",
    {
      testAbsolutePath: "file:directory/deep/tree",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "absolute path #6",
    {
      testAbsolutePath: "file:C:/directory/deep/tree",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not empty string #1",
    {
      notEmptyString: "",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "not empty string #2",
    {
      notEmptyString2: "",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty string #1",
    {
      emptyString: "1",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "empty string #2",
    {
      emptyString2: "1",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with not minimum and maximum",
    {
      integerWithNotMinMax: 10,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer with not minimum",
    {
      integerNotWithMinimum: 5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer zero",
    {
      integerZero: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "integer not zero",
    {
      integerNotZero: 0,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "several not in number type",
    {
      notMultipleOf: 5,
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createSuccessTestCase(
    "webpack schema",
    { mode: "development" },
    {},
    webpackSchema,
  );

  // A rule condition that is a string has to be an absolute path, and saying so once beats
  // listing every branch of the condition schema that the value also failed
  for (const [_name, exclude, expectedPath] of [
    ["a string", "node_modules", "configuration.module.rules[0].exclude"],
    ["an array", ["node_modules"], "configuration.module.rules[0].exclude[0]"],
  ]) {
    it(`should report a relative rule condition given as ${_name} without listing every branch`, () => {
      let message;

      try {
        validate(
          webpackSchema,
          {
            module: {
              rules: [{ test: /\.js$/, exclude, use: ["babel-loader"] }],
            },
          },
          {},
        );
      } catch (error) {
        if (error.name !== "ValidationError") {
          throw error;
        }

        message = error.message;
      }

      assert.strictEqual(
        message.split("\n").slice(1).join("\n"),
        ` - ${expectedPath}: The provided value "node_modules" is not an absolute path!`,
      );
    });
  }

  // The type of a string an `absolutePath` keyword applies to says which strings are accepted,
  // a bare `string` reads as though any would do
  createFailedTestCase(
    "absolutePath in a list of alternatives",
    { testAbsolutePath: 1 },
    (msg) => {
      assert.ok(msg.includes("should be an absolute path string."), msg);
      assert.ok(!msg.includes("should be a string."), msg);
    },
  );

  // `import.meta.resolve()` returns a `file://` URL, so every option of webpack's own schema that
  // takes an absolute path has to accept one - these are all of them
  const WEBPACK_FILE_URL = "file:///directory/deep/tree";
  // The same URL with the single slash Node's URL parser normalizes to three
  const WEBPACK_SHORT_FILE_URL = "file:/directory/deep/tree";

  /** @type {Record<string, Record<string, EXPECTED_ANY>>} */
  const webpackAbsolutePathOptions = {
    "cache.cacheDirectory": {
      cache: { type: "filesystem", cacheDirectory: WEBPACK_FILE_URL },
    },
    "cache.cacheLocation": {
      cache: { type: "filesystem", cacheLocation: WEBPACK_FILE_URL },
    },
    "cache.immutablePaths": {
      cache: { type: "filesystem", immutablePaths: [WEBPACK_FILE_URL] },
    },
    "cache.managedPaths": {
      cache: { type: "filesystem", managedPaths: [WEBPACK_FILE_URL] },
    },
    context: { context: WEBPACK_FILE_URL },
    "dotenv.dir": { dotenv: { dir: WEBPACK_FILE_URL } },
    "experiments.buildHttp.cacheLocation": {
      experiments: {
        buildHttp: { allowedUris: [], cacheLocation: WEBPACK_FILE_URL },
      },
    },
    "experiments.buildHttp.lockfileLocation": {
      experiments: {
        buildHttp: { allowedUris: [], lockfileLocation: WEBPACK_FILE_URL },
      },
    },
    "module.defaultRules.exclude": {
      module: { defaultRules: [{ exclude: WEBPACK_FILE_URL }] },
    },
    "module.defaultRules.include": {
      module: { defaultRules: [{ include: WEBPACK_FILE_URL }] },
    },
    "module.defaultRules.issuer": {
      module: { defaultRules: [{ issuer: WEBPACK_FILE_URL }] },
    },
    "module.defaultRules.realResource": {
      module: { defaultRules: [{ realResource: WEBPACK_FILE_URL }] },
    },
    "module.defaultRules.resolve.restrictions": {
      module: {
        defaultRules: [{ resolve: { restrictions: [WEBPACK_FILE_URL] } }],
      },
    },
    "module.defaultRules.resource": {
      module: { defaultRules: [{ resource: WEBPACK_FILE_URL }] },
    },
    "module.defaultRules.test": {
      module: { defaultRules: [{ test: WEBPACK_FILE_URL }] },
    },
    "module.noParse": { module: { noParse: WEBPACK_FILE_URL } },
    "module.noParse[]": { module: { noParse: [WEBPACK_FILE_URL] } },
    "module.rules.exclude": {
      module: { rules: [{ exclude: WEBPACK_FILE_URL }] },
    },
    "module.rules.include": {
      module: { rules: [{ include: WEBPACK_FILE_URL }] },
    },
    "module.rules.issuer": {
      module: { rules: [{ issuer: WEBPACK_FILE_URL }] },
    },
    "module.rules.realResource": {
      module: { rules: [{ realResource: WEBPACK_FILE_URL }] },
    },
    "module.rules.resolve.restrictions": {
      module: { rules: [{ resolve: { restrictions: [WEBPACK_FILE_URL] } }] },
    },
    "module.rules.resource": {
      module: { rules: [{ resource: WEBPACK_FILE_URL }] },
    },
    "module.rules.test": { module: { rules: [{ test: WEBPACK_FILE_URL }] } },
    "output.path": { output: { path: WEBPACK_FILE_URL } },
    recordsInputPath: { recordsInputPath: WEBPACK_FILE_URL },
    recordsOutputPath: { recordsOutputPath: WEBPACK_FILE_URL },
    recordsPath: { recordsPath: WEBPACK_FILE_URL },
    "resolve.restrictions": { resolve: { restrictions: [WEBPACK_FILE_URL] } },
    "resolveLoader.restrictions": {
      resolveLoader: { restrictions: [WEBPACK_FILE_URL] },
    },
    "snapshot.immutablePaths": {
      snapshot: { immutablePaths: [WEBPACK_FILE_URL] },
    },
    "snapshot.managedPaths": { snapshot: { managedPaths: [WEBPACK_FILE_URL] } },
    "snapshot.unmanagedPaths": {
      snapshot: { unmanagedPaths: [WEBPACK_FILE_URL] },
    },
    "stats.context": { stats: { context: WEBPACK_FILE_URL } },
  };

  for (const [option, config] of Object.entries(webpackAbsolutePathOptions)) {
    createSuccessTestCase(
      `\`file://\` for the webpack option \`${option}\``,
      config,
      {},
      webpackSchema,
    );

    createSuccessTestCase(
      `\`file:/\` for the webpack option \`${option}\``,
      JSON.parse(
        JSON.stringify(config)
          .split(WEBPACK_FILE_URL)
          .join(WEBPACK_SHORT_FILE_URL),
      ),
      {},
      webpackSchema,
    );
  }

  // The prefix must not turn an option that wants a relative path into an absolute one
  for (const [option, config] of [
    ["output.filename", { output: { filename: WEBPACK_FILE_URL } }],
    [
      "output.sourceMapFilename",
      { output: { sourceMapFilename: WEBPACK_FILE_URL } },
    ],
    [
      "output.assetModuleFilename",
      { output: { assetModuleFilename: WEBPACK_FILE_URL } },
    ],
  ]) {
    it(`should fail validation for \`file://\` for the relative webpack option \`${option}\``, () => {
      assert.throws(
        () => validate(webpackSchema, config),
        /is an absolute path!/,
      );
    });
  }

  createFailedTestCase(
    "formatExclusiveMaximum #1",
    {
      formatExclusiveMaximum: "2016-02-05",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "formatExclusiveMaximum #2",
    {
      formatExclusiveMaximum: "2016-12-27",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "enum and undefinedAsNull",
    {
      enumKeywordAndUndefined: "foo",
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with enum and undefinedAsNull",
    {
      arrayStringAndEnum: ["foo", "bar", 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createSuccessTestCase("array with enum and undefinedAsNull and undefined", {
    arrayStringAndEnum: ["foo", undefined],
  });

  createFailedTestCase(
    "array with enum and undefinedAsNull #2",
    {
      arrayStringAndEnum: ["foo", "bar", undefined, 1],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "array with enum and undefinedAsNull #3",
    {
      arrayStringAndEnumAndNoUndefined: ["foo", "bar", undefined],
    },
    (msg, t) => t.assert.snapshot(msg),
  );

  createFailedTestCase(
    "string and undefinedAsNull",
    {
      stringTypeAndUndefinedAsNull: 1,
    },
    (msg, t) => t.assert.snapshot(msg),
  );
});
