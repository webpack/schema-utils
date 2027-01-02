export = runtime;
/**
 * - `equal` is the deep equality for `const`, `enum` and `uniqueItems`
 * - `ucs2length` is the string length in code points for `minLength` and `maxLength`
 * - `uri` is the URI parser for `$ref` to an `$id`
 * - `formats` are the formats of `ajv-formats` for `format`, with the exact comparators of `util/formats.js`
 * @type {{ equal: (a: unknown, b: unknown) => boolean, ucs2length: (str: string) => number, uri: import("ajv/dist/types").UriResolver, formats: Record<string, import("ajv").Format> }}
 */
declare const runtime: {
  equal: (a: unknown, b: unknown) => boolean;
  ucs2length: (str: string) => number;
  uri: import("ajv/dist/types").UriResolver;
  formats: Record<string, import("ajv").Format>;
};
