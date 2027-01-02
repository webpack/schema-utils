export = equal;
/**
 * Deep equality with the answers of `fast-deep-equal`, which `ajv` compares with.
 *
 * WHY: a minified check gets this function by its source, so it must use nothing declared outside
 * it. The one of `fast-deep-equal` does since 3.1.5, and coverage counters would as well.
 * @param {unknown} a a value
 * @param {unknown} b another value
 * @returns {boolean} whether both are equal
 */
declare function equal(a: unknown, b: unknown): boolean;
