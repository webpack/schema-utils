/**
 * @template T
 * @typedef {() => T} FunctionReturning
 */
export type FunctionReturning<T> = () => T;
/**
 * @template T
 * @param {FunctionReturning<T>} fn memorized function
 * @returns {FunctionReturning<T>} new function
 */
declare const memoize: <T>(fn: FunctionReturning<T>) => FunctionReturning<T>;
export default memoize;
