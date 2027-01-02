/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").SchemaValidateFunction} SchemaValidateFunction */
/** @typedef {import("ajv").AnySchemaObject} AnySchemaObject */
/** @typedef {import("ajv").ValidateFunction} ValidateFunction */
export type Ajv = import("ajv").default;
export type SchemaValidateFunction = import("ajv").SchemaValidateFunction;
export type AnySchemaObject = import("ajv").AnySchemaObject;
export type ValidateFunction = import("ajv").ValidateFunction;
/**
 * Whether an `undefined` is turned into `null` for a schema: only when `null` is valid for it, the
 * schema has an `enum` with `null` and nothing else that validates. Otherwise `null` would be
 * written into the options by a schema that fails, i.e. a branch of an `anyOf`, and a next branch
 * that accepts `undefined` would fail too. `undefined` fails a `type` anyway.
 * Keep in sync with `precompile.js`, which uses this one.
 * @param {AnySchemaObject} parentSchema schema with `undefinedAsNull`
 * @returns {boolean} true when `null` passes the schema
 */
declare function acceptsNull(parentSchema: AnySchemaObject): boolean;
/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} configured ajv
 */
declare function addUndefinedAsNullKeyword(ajv: Ajv): Ajv;
export { acceptsNull };
export default addUndefinedAsNullKeyword;
