// The helpers a precompiled check (see `precompile.js`) loads at runtime.
//
// WHY: the generated module requires `schema-utils/dist/runtime` instead of `ajv/dist/runtime/*`
// because the packages shipping a check depend on `schema-utils`, not on `ajv`, which is not
// guaranteed to be resolvable from their files. Every helper is a getter, so a check only loads
// the ones its schema needs.

/** @type {Record<string, import("ajv").Format> | undefined} */
let formats;

/**
 * - `equal` is the deep equality for `const`, `enum` and `uniqueItems`
 * - `ucs2length` is the string length in code points for `minLength` and `maxLength`
 * - `uri` is the URI parser for `$ref` to an `$id`
 * - `formats` are the formats of `ajv-formats` for `format`, with the exact comparators of `util/formats.js`
 * @type {{ equal: (a: unknown, b: unknown) => boolean, ucs2length: (str: string) => number, uri: import("ajv/dist/types").UriResolver, formats: Record<string, import("ajv").Format> }}
 */
const runtime = {
  get equal() {
    // The type of `ajv` for it cannot be called with `node16` module resolution
    return /** @type {(a: unknown, b: unknown) => boolean} */ (
      /** @type {unknown} */ (require("ajv/dist/runtime/equal").default)
    );
  },
  get ucs2length() {
    return require("ajv/dist/runtime/ucs2length").default;
  },
  get uri() {
    return require("ajv/dist/runtime/uri").default;
  },
  get formats() {
    if (!formats) {
      const { withComparators } = require("./util/formats");

      formats = withComparators(
        require("ajv-formats/dist/formats").fullFormats,
      );
    }

    return formats;
  },
};

module.exports = runtime;
