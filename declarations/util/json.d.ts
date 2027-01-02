/**
 * `JSON.parse` for the content of a file, which an editor on Windows can start with a byte order
 * mark that `JSON.parse` rejects.
 * @param {string} content content of a JSON file
 * @returns {unknown} parsed value
 */
declare function parseJson(content: string): unknown;
export default parseJson;
