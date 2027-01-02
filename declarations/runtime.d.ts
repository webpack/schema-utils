export = runtime;
/**
 * - `equal` is the deep equality for `const`, `enum` and `uniqueItems`
 * - `ucs2length` is the string length in code points for `minLength` and `maxLength`
 * - `uri` is the URI parser for `$ref` to an `$id`
 * - `formats` are the formats of `ajv-formats` for `format`, with the exact comparators of `util/formats.js`
 * @type {{ equal: (a: any, b: any) => boolean, ucs2length: (str: string) => number, uri: any, formats: Record<string, any> }}
 */
declare const runtime: {
  equal: (a: any, b: any) => boolean;
  ucs2length: (str: string) => number;
  uri: any;
  formats: Record<string, any>;
};
