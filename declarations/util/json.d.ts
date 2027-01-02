/**
 * `JSON.parse` for the content of a file, which an editor on Windows can start with a byte order
 * mark that `JSON.parse` rejects.
 * @param {string} content content of a JSON file
 * @returns {EXPECTED_ANY} parsed value
 */
declare function parseJson(content: string): EXPECTED_ANY;
export type EXPECTED_ANY = any;
/** @typedef {any} EXPECTED_ANY */
export default parseJson;
