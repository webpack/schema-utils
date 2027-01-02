// The helpers a precompiled check (see `precompile.js`) loads at runtime.
//
// WHY: the generated module requires `schema-utils/dist/runtime` instead of `ajv/dist/runtime/*`
// because the packages shipping a check depend on `schema-utils`, not on `ajv`, which is not
// guaranteed to be resolvable from their files. Every helper is a getter, so a check only loads
// the ones its schema needs.

/* eslint-disable jsdoc/reject-any-type */

/** @type {Record<string, any> | undefined} */
let formats;

/**
 * - `equal` is the deep equality for `const`, `enum` and `uniqueItems`
 * - `ucs2length` is the string length in code points for `minLength` and `maxLength`
 * - `uri` is the URI parser for `$ref` to an `$id`
 * - `formats` are the formats of `ajv-formats` for `format`, with the exact comparators of `util/formats.js`
 * @type {{ equal: (a: any, b: any) => boolean, ucs2length: (str: string) => number, uri: any, formats: Record<string, any> }}
 */
const runtime = /** @type {any} */ ({});

Object.defineProperties(runtime, {
  equal: {
    enumerable: true,
    get: () => require("ajv/dist/runtime/equal").default,
  },
  ucs2length: {
    enumerable: true,
    get: () => require("ajv/dist/runtime/ucs2length").default,
  },
  uri: {
    enumerable: true,
    get: () => require("ajv/dist/runtime/uri").default,
  },
  formats: {
    enumerable: true,
    get: () => {
      if (!formats) {
        const { withComparators } = require("./util/formats");

        formats = withComparators(
          require("ajv-formats/dist/formats").fullFormats,
        );
      }

      return formats;
    },
  },
});

module.exports = runtime;
