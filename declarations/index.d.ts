/** @typedef {import("./validate").Schema} Schema */
/** @typedef {import("./validate").JSONSchema4} JSONSchema4 */
/** @typedef {import("./validate").JSONSchema6} JSONSchema6 */
/** @typedef {import("./validate").JSONSchema7} JSONSchema7 */
/** @typedef {import("./validate").ExtendedSchema} ExtendedSchema */
/** @typedef {import("./validate").ValidationErrorConfiguration} ValidationErrorConfiguration */
/** @typedef {import("./validate").SchemaUtilErrorObject} SchemaUtilErrorObject */
/** @typedef {import("./validate").PostFormatter} PostFormatter */
/** @typedef {import("./validate").PrecompiledCheck} PrecompiledCheck */
/** @typedef {import("./precompile").PrecompileOptions} PrecompileOptions */
export { ValidationError };
export { disableValidation };
export { enableValidation };
export { needValidate };
export { precompile };
export { validate };
export type Schema = import("./validate").Schema;
export type JSONSchema4 = import("./validate").JSONSchema4;
export type JSONSchema6 = import("./validate").JSONSchema6;
export type JSONSchema7 = import("./validate").JSONSchema7;
export type ExtendedSchema = import("./validate").ExtendedSchema;
export type ValidationErrorConfiguration =
  import("./validate").ValidationErrorConfiguration;
export type SchemaUtilErrorObject = import("./validate").SchemaUtilErrorObject;
export type PostFormatter = import("./validate").PostFormatter;
export type PrecompiledCheck = import("./validate").PrecompiledCheck;
export type PrecompileOptions = import("./precompile").PrecompileOptions;
import {
  ValidationError,
  disableValidation,
  enableValidation,
  needValidate,
  validate,
} from "./validate";
/**
 * @param {Parameters<typeof import("./precompile").default>} args arguments
 * @returns {ReturnType<typeof import("./precompile").default>} source of the module
 */
declare const precompile: (
  ...args: Parameters<typeof import("./precompile").default>
) => ReturnType<typeof import("./precompile").default>;
