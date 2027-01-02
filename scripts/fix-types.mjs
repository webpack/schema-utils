/*
 * Runs after `tsc` in `npm run build:types`.
 *
 * For a file with `module.exports = value` and `@typedef`s TypeScript 7 emits
 *
 *   export = value;
 *   export type Options = { ... };
 *
 * Older versions of TypeScript reject this (TS2309). Every version accepts the types as members of a
 * namespace that merges with the exported value:
 *
 *   export = value;
 *   type Options = { ... };
 *   declare namespace value { export { Options }; }
 */

import fs from "fs/promises";
import path from "path";

// npm runs scripts in the root of the package
const declarations = path.resolve("declarations");

/**
 * @param {string} content content of a declaration file
 * @returns {string} content that every version of TypeScript accepts
 */
function moveTypesToNamespace(content) {
  const exported = /^export = (\w+);$/m.exec(content);

  if (!exported) {
    return content;
  }

  /** @type {string[]} */
  const names = [];
  const result = content.replace(
    /^export ((?:type|interface) (\w+))/gm,
    (_match, declaration, name) => {
      names.push(name);

      return declaration;
    },
  );

  if (/^export (?!= )/m.test(result)) {
    throw new Error("Unexpected export next to `export =`");
  }

  return names.length > 0
    ? `${result.trimEnd()}\ndeclare namespace ${exported[1]} {\n  export { ${names.join(", ")} };\n}\n`
    : content;
}

for (const name of await fs.readdir(declarations, { recursive: true })) {
  if (name.endsWith(".d.ts")) {
    const file = path.join(declarations, name);
    const content = await fs.readFile(file, "utf8");

    try {
      await fs.writeFile(file, moveTypesToNamespace(content));
    } catch (error) {
      throw new Error(`Cannot fix ${name}`, { cause: error });
    }
  }
}
