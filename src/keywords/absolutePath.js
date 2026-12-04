// The declarations of this module have always exported these types, keep them for deep imports
/* eslint-disable webpack/prefer-import-tag */
/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").KeywordCxt} KeywordCxt */
/** @typedef {import("ajv").KeywordErrorDefinition} KeywordErrorDefinition */
/** @typedef {import("ajv").Name} Name */
/* eslint-enable webpack/prefer-import-tag */

// (?:file:(?=\/))? - optional file: scheme, which Node's URL parser takes with any number of
//   slashes after it, the lookahead leaving the first one to the path itself
// [A-Za-z]:(\\|\/) - Windows absolute path
// \\ - Windows path from the root of the current drive (`\foo`) or network path (`\\server`)
// \/ - Unix-like OS absolute path
// Keep in sync with `precompile.js`
const ABSOLUTE_PATH_REGEXP = /^(?:file:(?=\/))?(?:[A-Za-z]:(\\|\/)|\\|\/)/i;

/**
 * @param {string} data data
 * @param {boolean} shouldBeAbsolute true when should be absolute path, otherwise false
 * @returns {string | undefined} message of the error, undefined when the value is valid
 */
function getAbsolutePathError(data, shouldBeAbsolute) {
  if (ABSOLUTE_PATH_REGEXP.test(data) !== shouldBeAbsolute) {
    return shouldBeAbsolute
      ? `The provided value ${JSON.stringify(data)} is not an absolute path!`
      : `A relative path is expected. However, the provided value ${JSON.stringify(
          data,
        )} is an absolute path!`;
  }

  if (data.includes("!")) {
    return `The provided value ${JSON.stringify(
      data,
    )} contains exclamation mark (!) which is not allowed because it's reserved for loader syntax.`;
  }

  return undefined;
}

/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} configured ajv
 */
function addAbsolutePathKeyword(ajv) {
  const { _ } = require("ajv");

  /** @type {KeywordErrorDefinition} */
  const error = {
    message: ({ params }) => _`${params.message}`,
    params: ({ params }) => _`{absolutePath: ${params.absolutePath}}`,
  };

  ajv.addKeyword({
    keyword: "absolutePath",
    type: "string",
    schemaType: "boolean",
    error,
    // WHY: generated code reports the error the way built-in keywords do. A `compile` keyword
    // returns its errors in an array that `ajv` concatenates to all the errors so far, which takes
    // quadratic time in the amount of rejected paths.
    /**
     * @param {KeywordCxt} cxt context
     */
    code(cxt) {
      const { gen, data, schema } = cxt;
      const getError = gen.scopeValue("func", { ref: getAbsolutePathError });
      const message = gen.const(
        "absolutePathError",
        _`${getError}(${data}, ${schema})`,
      );

      cxt.setParams({ message, absolutePath: data });
      cxt.fail(_`${message} !== undefined`);
    },
  });

  return ajv;
}

export { ABSOLUTE_PATH_REGEXP, getAbsolutePathError };

export default addAbsolutePathKeyword;
