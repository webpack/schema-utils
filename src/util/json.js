/**
 * `JSON.parse` for the content of a file, which an editor on Windows can start with a byte order
 * mark that `JSON.parse` rejects.
 * @param {string} content content of a JSON file
 * @returns {EXPECTED_ANY} parsed value
 */
function parseJson(content) {
  return JSON.parse(
    content.charCodeAt(0) === 0xfeff ? content.slice(1) : content,
  );
}

// eslint-disable-next-line jsdoc/reject-any-type
/** @typedef {any} EXPECTED_ANY */

export default parseJson;
