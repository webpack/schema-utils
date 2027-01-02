/**
 * Deep equality with the answers of `fast-deep-equal`, which `ajv` compares with.
 *
 * WHY: a minified check gets this function by its source, so it must use nothing declared outside
 * it. The one of `fast-deep-equal` does since 3.1.5, and coverage counters would as well.
 * @param {unknown} a a value
 * @param {unknown} b another value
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

  const objectA = /** @type {Record<string, unknown>} */ (a);
  const objectB = /** @type {Record<string, unknown>} */ (b);

  if (Array.isArray(a)) {
    if (a.length !== objectB.length) return false;

    for (let i = 0; i < a.length; i++) {
      if (!equal(a[i], objectB[i])) return false;
    }

    return true;
  }

  if (a.constructor === RegExp) {
    return objectA.source === objectB.source && objectA.flags === objectB.flags;
  }

  // A value with its own conversion, as a `Date`, is compared by it
  for (const name of ["valueOf", "toString"]) {
    if (
      objectA[name] !==
        /** @type {Record<string, unknown>} */ (
          /** @type {unknown} */ (Object.prototype)
        )[name] &&
      typeof objectA[name] === "function" &&
      typeof objectB[name] === "function"
    ) {
      return objectA[name]() === objectB[name]();
    }
  }

  const keys = Object.keys(a);

  if (keys.length !== Object.keys(b).length) return false;

  for (const key of keys) {
    if (
      !Object.prototype.hasOwnProperty.call(b, key) ||
      !equal(objectA[key], objectB[key])
    ) {
      return false;
    }
  }

  return true;
}

module.exports = equal;
