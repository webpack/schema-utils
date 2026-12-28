// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

/**
 * Deep equality with the answers of `fast-deep-equal`, which `ajv` compares with.
 *
 * WHY: a minified check gets this function by its source, so it must use nothing declared outside
 * it. The one of `fast-deep-equal` does since 3.1.5, and coverage counters would as well.
 * @param {EXPECTED_ANY} a a value
 * @param {EXPECTED_ANY} b another value
 * @returns {boolean} whether both are equal
 */
/* istanbul ignore next */
function equal(a, b) {
  if (a === b) return true;

  if (!a || !b || typeof a !== "object" || typeof b !== "object") {
    // Only `NaN` differs from itself
    return Number.isNaN(a) && Number.isNaN(b);
  }

  if (a.constructor !== b.constructor) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;

    for (let i = 0; i < a.length; i++) {
      if (!equal(a[i], b[i])) return false;
    }

    return true;
  }

  if (a.constructor === RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }

  // A value with its own conversion, as a `Date`, is compared by it
  for (const name of ["valueOf", "toString"]) {
    if (
      a[name] !== /** @type {EXPECTED_ANY} */ (Object.prototype)[name] &&
      typeof a[name] === "function" &&
      typeof b[name] === "function"
    ) {
      return a[name]() === b[name]();
    }
  }

  const keys = Object.keys(a);

  if (keys.length !== Object.keys(b).length) return false;

  for (const key of keys) {
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !equal(a[key], b[key])
    ) {
      return false;
    }
  }

  return true;
}

module.exports = equal;
