// The types of the public API, an `@import` would not export them
/* eslint-disable webpack/prefer-import-tag */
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
/* eslint-enable webpack/prefer-import-tag */

const {
  ValidationError,
  disableValidation,
  enableValidation,
  needValidate,
  validate,
} = require("./validate");

/**
 * @param {Parameters<typeof import("./precompile").default>} args arguments
 * @returns {ReturnType<typeof import("./precompile").default>} source of the module
 */
// Loaded on demand, a precompiled schema is generated at build time, never at runtime
const precompile = (...args) => require("./precompile").default(...args);

module.exports.ValidationError = ValidationError;
module.exports.disableValidation = disableValidation;
module.exports.enableValidation = enableValidation;
module.exports.needValidate = needValidate;
module.exports.precompile = precompile;
module.exports.validate = validate;
