export default addAbsolutePathKeyword;
/** @import { default as Ajv, KeywordCxt, KeywordErrorDefinition } from "ajv" */
export const ABSOLUTE_PATH_REGEXP: RegExp;
/**
 * @param {string} data data
 * @param {boolean} shouldBeAbsolute true when should be absolute path, otherwise false
 * @returns {string | undefined} message of the error, undefined when the value is valid
 */
export function getAbsolutePathError(
  data: string,
  shouldBeAbsolute: boolean,
): string | undefined;
/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} configured ajv
 */
declare function addAbsolutePathKeyword(ajv: Ajv): Ajv;
import type { default as Ajv } from "ajv";
