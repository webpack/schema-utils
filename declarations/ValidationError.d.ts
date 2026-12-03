export default ValidationError;
export type JSONSchema6 = import("json-schema").JSONSchema6;
export type JSONSchema7 = import("json-schema").JSONSchema7;
export type Schema = import("./validate").Schema;
export type ValidationErrorConfiguration =
  import("./validate").ValidationErrorConfiguration;
export type PostFormatter = import("./validate").PostFormatter;
export type SchemaUtilErrorObject = import("./validate").SchemaUtilErrorObject;
export type EXPECTED_ANY = any;
declare class ValidationError extends Error {
  /**
   * @param {SchemaUtilErrorObject[]} errors array of error objects
   * @param {Schema} schema schema
   * @param {ValidationErrorConfiguration} configuration configuration
   */
  constructor(
    errors: SchemaUtilErrorObject[],
    schema: Schema,
    configuration?: ValidationErrorConfiguration,
  );
  /** @type {SchemaUtilErrorObject[]} */
  errors: SchemaUtilErrorObject[];
  /** @type {Schema} */
  schema: Schema;
  /** @type {string} */
  headerName: string;
  /** @type {string} */
  baseDataPath: string;
  /** @type {PostFormatter | null} */
  postFormatter: PostFormatter | null;
  /**
   * Formatted schemas, for `logic` true and false
   * @type {Map<Schema, [string | undefined, string | undefined]>}
   */
  formattedSchemas: Map<Schema, [string | undefined, string | undefined]>;
  /**
   * How many times a schema has been formatted as `(recursive)`
   * @type {number}
   */
  recursiveSchemas: number;
  /** @type {Map<string, Schema> | undefined} */
  schemaIds: Map<string, Schema> | undefined;
  /**
   * The schemas with an `$id` or an `$anchor`, by every URI they can be referred to with.
   * @returns {Map<string, Schema>} schemas by URI
   */
  getSchemaIds(): Map<string, Schema>;
  /**
   * Resolves a `$ref` of the schema: a JSON pointer, an anchor or the `$id` of a schema, with or
   * without a JSON pointer.
   * @param {string} ref ref
   * @returns {Schema | undefined} schema, undefined when the ref cannot be resolved
   */
  getSchemaPart(ref: string): Schema | undefined;
  /**
   * Follows the `$ref` of a schema until it gets to one without, or to one it has already seen.
   * @param {Schema} schema schema
   * @returns {Schema} schema the refs lead to
   */
  resolveRefs(schema: Schema): Schema;
  /**
   * Whether a schema would be formatted to a composite type: an object, an array or a union. The
   * type of a property is only listed when it is not one, so the schema of a property does not
   * have to be formatted when it is - formatting every property of every object nested in an
   * object takes exponential time when the objects refer to the same definitions.
   * @param {Schema} schema schema
   * @param {Set<Schema>=} seen schemas already looked at
   * @returns {boolean} true when the formatted schema is composite
   */
  isCompositeSchema(schema: Schema, seen?: Set<Schema> | undefined): boolean;
  /**
   * @param {Schema} schema schema
   * @param {boolean} logic logic
   * @param {object[]} prevSchemas prev schemas
   * @returns {string} formatted schema
   */
  formatSchema(schema: Schema, logic?: boolean, prevSchemas?: object[]): string;
  /**
   * @param {Schema} schema schema
   * @param {boolean} logic logic
   * @param {object[]} prevSchemas schemas `schema` is nested in
   * @returns {string} formatted schema
   */
  formatSchemaUncached(
    schema: Schema,
    logic: boolean,
    prevSchemas: object[],
  ): string;
  /**
   * @param {Schema=} schemaPart schema part
   * @param {(boolean | string[])=} additionalPath additional path
   * @param {boolean=} needDot true when need dot
   * @param {boolean=} logic logic
   * @returns {string} schema part text
   */
  getSchemaPartText(
    schemaPart?: Schema | undefined,
    additionalPath?: (boolean | string[]) | undefined,
    needDot?: boolean | undefined,
    logic?: boolean | undefined,
  ): string;
  /**
   * @param {Schema=} schemaPart schema part
   * @returns {string} schema part description
   */
  getSchemaPartDescription(schemaPart?: Schema | undefined): string;
  /**
   * @param {string} errorInstancePath instance path of an error, a JSON pointer
   * @returns {string} instance path for a message, i.e. `configuration.rules[0]`
   */
  formatInstancePath(errorInstancePath: string): string;
  /**
   * @param {SchemaUtilErrorObject} error error object
   * @returns {string} formatted error object
   */
  formatValidationError(error: SchemaUtilErrorObject): string;
  /**
   * @param {SchemaUtilErrorObject[]} errors errors
   * @returns {string} formatted errors
   */
  formatValidationErrors(errors: SchemaUtilErrorObject[]): string;
}
