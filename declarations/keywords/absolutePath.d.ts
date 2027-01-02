/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").KeywordCxt} KeywordCxt */
/** @typedef {import("ajv").KeywordErrorDefinition} KeywordErrorDefinition */
/** @typedef {import("ajv").Name} Name */
export type Ajv = import("ajv").default;
export type KeywordCxt = import("ajv").KeywordCxt;
export type KeywordErrorDefinition = import("ajv").KeywordErrorDefinition;
export type Name = import("ajv").Name;
declare const ABSOLUTE_PATH_REGEXP: RegExp;
/**
 * @param {string} data data
 * @param {boolean} shouldBeAbsolute true when should be absolute path, otherwise false
 * @returns {string | undefined} message of the error, undefined when the value is valid
 */
declare function getAbsolutePathError(
  data: string,
  shouldBeAbsolute: boolean,
): string | undefined;
/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} configured ajv
 */
declare function addAbsolutePathKeyword(ajv: Ajv): Ajv;
export { ABSOLUTE_PATH_REGEXP, getAbsolutePathError };
export default addAbsolutePathKeyword;
