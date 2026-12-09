// The declarations of this module have always exported these types, keep them for deep imports
/* eslint-disable webpack/prefer-import-tag */
/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").SchemaValidateFunction} SchemaValidateFunction */
/** @typedef {import("ajv").AnySchemaObject} AnySchemaObject */
/** @typedef {import("ajv").ValidateFunction} ValidateFunction */
/* eslint-enable webpack/prefer-import-tag */

// The keywords a schema with `undefinedAsNull` can have besides `enum`: none of them validates.
// `cli`, `tsType` and `added` are webpack schema annotations (CLI flags, the TypeScript type
// string, and `@since`); they do not constrain the value.
const ANNOTATIONS = new Set([
  "undefinedAsNull",
  "enum",
  "title",
  "description",
  "link",
  "$comment",
  "default",
  "examples",
  "deprecated",
  "readOnly",
  "writeOnly",
  "$id",
  "$schema",
  "$defs",
  "definitions",
  "cli",
  "tsType",
  "added",
]);

/**
 * Whether an `undefined` is turned into `null` for a schema: only when `null` is valid for it, the
 * schema has an `enum` with `null` and nothing else that validates. Otherwise `null` would be
 * written into the options by a schema that fails, i.e. a branch of an `anyOf`, and a next branch
 * that accepts `undefined` would fail too. `undefined` fails a `type` anyway.
 * Keep in sync with `precompile.js`, which uses this one.
 * @param {AnySchemaObject} parentSchema schema with `undefinedAsNull`
 * @returns {boolean} true when `null` passes the schema
 */
function acceptsNull(parentSchema) {
  return (
    Array.isArray(parentSchema.enum) &&
    parentSchema.enum.includes(null) &&
    Object.keys(parentSchema).every((key) => ANNOTATIONS.has(key))
  );
}

/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} configured ajv
 */
function addUndefinedAsNullKeyword(ajv) {
  ajv.addKeyword({
    keyword: "undefinedAsNull",
    before: "enum",
    modifying: true,
    /** @type {SchemaValidateFunction} */
    validate(kwVal, data, metadata, dataCxt) {
      if (kwVal && dataCxt && metadata && acceptsNull(metadata)) {
        const idx = dataCxt.parentDataProperty;

        if (typeof dataCxt.parentData[idx] === "undefined") {
          dataCxt.parentData[dataCxt.parentDataProperty] = null;
        }
      }

      return true;
    },
  });

  return ajv;
}

export { acceptsNull };

export default addUndefinedAsNullKeyword;
