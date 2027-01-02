// The declarations of this module have always exported these types, keep them for deep imports
/* eslint-disable webpack/prefer-import-tag */
/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").AnySchemaObject} AnySchemaObject */
/** @typedef {import("ajv").KeywordCxt} KeywordCxt */
/** @typedef {import("./validate").Schema} Schema */
/* eslint-enable webpack/prefer-import-tag */

// Compiles a schema into a standalone check, a module exporting `(value) => boolean` that
// `validate` takes as its fourth argument, so a valid value never loads `ajv`.
//
// WHY: compiling a schema with `ajv` at runtime costs about 150ms for the first schema of a process
// (loading `ajv` itself) and a few up to tens of milliseconds for every other one, which every
// webpack plugin and loader pays on every start. The check only answers whether the value is
// valid, the full validation still runs to build the error message when it is not.

const RUNTIME = "schema-utils/dist/runtime";

// What an ES module check imports the runtime helpers as, and from where: Node.js resolves a
// path in a package without an `exports` field only with its extension
const RUNTIME_BINDING = "schemaUtilsRuntime";
const RUNTIME_MODULE = `${RUNTIME}.js`;

/**
 * @param {Ajv} ajv ajv
 * @param {boolean} hoist whether to keep the values a keyword needs in module scope
 * @returns {void}
 */
function addKeywords(ajv, hoist) {
  const { Name, _ } = require("ajv");

  // The same constructors `ajv-keywords` accepts
  const CONSTRUCTORS = [
    "Object",
    "Array",
    "Function",
    "Number",
    "String",
    "Date",
    "RegExp",
    "Buffer",
    "Promise",
  ];

  ajv.addKeyword({
    keyword: "instanceof",
    schemaType: ["string", "array"],
    /**
     * @param {KeywordCxt} cxt context
     */
    code(cxt) {
      const { data, schema } = cxt;
      const names = Array.isArray(schema) ? schema : [schema];

      for (const name of names) {
        if (!CONSTRUCTORS.includes(name)) {
          throw new Error(`invalid "instanceof" keyword value ${name}`);
        }
      }

      cxt.fail(
        names
          .map((name) => _`!(${data} instanceof ${new Name(name)})`)
          .reduce((a, b) => _`${a} && ${b}`),
      );
    },
  });

  ajv.addKeyword({
    keyword: "absolutePath",
    type: "string",
    schemaType: "boolean",
    /**
     * @param {KeywordCxt} cxt context
     */
    code(cxt) {
      const { data, gen, schema } = cxt;

      // Keep in sync with `keywords/absolutePath.js`. Minified, the regex is one constant for the
      // whole module, like any other value ajv keeps in scope, instead of a new one on every call.
      const absolutePathRegExp = hoist
        ? gen.scopeValue("pattern", {
            key: "absolutePath",
            ref: /^(?:file:(?=\/))?(?:[A-Za-z]:(\\|\/)|\\|\/)/i,
            code: _`/^(?:file:(?=\\/))?(?:[A-Za-z]:(\\\\|\\/)|\\\\|\\/)/i`,
          })
        : _`/^(?:file:(?=\\/))?(?:[A-Za-z]:(\\\\|\\/)|\\\\|\\/)/i`;

      cxt.fail(
        _`${data}.includes("!") || ${absolutePathRegExp}.test(${data}) !== ${schema}`,
      );
    },
  });

  ajv.addKeyword({
    keyword: "undefinedAsNull",
    before: "enum",
    modifying: true,
    /**
     * @param {KeywordCxt} cxt context
     */
    code(cxt) {
      const { gen, data, schema, parentSchema, it } = cxt;

      // Keep in sync with `keywords/undefinedAsNull.js` - the value is set to `null` in its parent
      // the way the full validation sets it, so a passing check leaves the same value behind
      if (
        !schema ||
        !require("./keywords/undefinedAsNull").acceptsNull(parentSchema) ||
        it.parentData === undefined ||
        it.parentDataProperty === undefined
      ) {
        return;
      }

      // The value itself has no parent to set when the check is called without one
      const condition =
        it.dataLevel === 0
          ? _`${data} === undefined && ${it.parentData} !== undefined`
          : _`${data} === undefined`;

      gen.if(condition, () => {
        gen.assign(
          _`${/** @type {import("ajv").Name} */ (it.parentData)}[${it.parentDataProperty}]`,
          null,
        );
        gen.assign(data, null);
      });
    },
  });
}

// Written into a check by their source, so each must use nothing declared outside it.
// Each helper is required by its own name: a request built from the name would make a bundler
// that bundles `schema-utils` parse every file in `ajv/dist/runtime`
const INLINE_HELPERS = {
  equal: () => require("./util/equal"),
  ucs2length: () => require("ajv/dist/runtime/ucs2length").default,
};

/**
 * @param {string} code generated code
 * @param {boolean} esm whether the code is an ES module
 * @param {boolean} inline whether to write the helper functions into the code
 * @returns {string} code loading the runtime helpers from `schema-utils`
 */
function useRuntime(code, esm, inline) {
  return code.replace(
    /require\("ajv\/dist\/runtime\/(\w+)"\)\.default/g,
    (match, name) => {
      if (!["equal", "ucs2length", "uri"].includes(name)) {
        throw new Error(`Unsupported "ajv" runtime helper "${name}"`);
      }

      // WHY: loading a helper through `schema-utils` costs about 1ms, more than the check itself
      // takes to run for most options - both functions are small and self-contained, `uri` is not
      if (inline && name !== "uri") {
        return `(${INLINE_HELPERS[/** @type {"equal" | "ucs2length"} */ (name)]().toString()})`;
      }

      // ajv keeps `require` for its helpers in an ES module too
      return esm
        ? `${RUNTIME_BINDING}.${name}`
        : `require(${JSON.stringify(RUNTIME)}).${name}`;
    },
  );
}

// Keywords whose value is a schema, an array of schemas or an object of schemas
const SCHEMA_KEYWORDS = [
  "additionalItems",
  "additionalProperties",
  "contains",
  "else",
  "if",
  "items",
  "not",
  "propertyNames",
  "then",
];
const SCHEMA_ARRAY_KEYWORDS = ["allOf", "anyOf", "items", "oneOf"];
const SCHEMA_MAP_KEYWORDS = [
  "$defs",
  "definitions",
  "dependencies",
  "patternProperties",
  "properties",
];
// Keywords that are not validation keywords but have to stay
const STRUCTURE_KEYWORDS = ["$id", "$schema", "$defs", "definitions"];

/**
 * The JSON pointers `$ref`s point to, as a tree of their segments.
 * @typedef {object} RefTargets
 * @property {Map<string, RefTargets>} children targets below, by segment
 * @property {boolean} target whether a `$ref` points here
 */

/**
 * @returns {RefTargets} empty tree
 */
function createRefTargets() {
  return { children: new Map(), target: false };
}

/**
 * Adds the JSON pointer of every `$ref` in a schema to the targets. A pointer is taken for every
 * document, an extra subtree kept where a pointer matches one that is not its target is harmless.
 * @param {unknown} schema schema
 * @param {RefTargets} targets targets to add to
 * @returns {RefTargets} targets
 */
function collectRefTargets(schema, targets) {
  /** @type {Set<unknown>} */
  const seen = new Set();
  const stack = [schema];

  while (stack.length > 0) {
    const node = /** @type {Record<string, unknown> | undefined} */ (
      stack.pop()
    );

    if (!node || typeof node !== "object" || seen.has(node)) {
      continue;
    }

    seen.add(node);

    if (typeof node.$ref === "string") {
      const hashIndex = node.$ref.indexOf("#");
      let pointer = hashIndex === -1 ? "" : node.$ref.slice(hashIndex + 1);

      try {
        pointer = decodeURIComponent(pointer);
      } catch (_err) {
        // Not percent-encoded
      }

      if (pointer.startsWith("/")) {
        let target = targets;

        for (const segment of pointer.slice(1).split("/")) {
          const key = segment.replace(/~1/g, "/").replace(/~0/g, "~");
          let child = target.children.get(key);

          if (!child) {
            child = createRefTargets();
            target.children.set(key, child);
          }

          target = child;
        }

        target.target = true;
      }
    }

    for (const key of Object.keys(node)) {
      stack.push(node[key]);
    }
  }

  return targets;
}

/**
 * @param {RefTargets[]} targets targets of a node
 * @param {string} key key in the node
 * @returns {RefTargets[]} targets of the value at the key
 */
function childTargets(targets, key) {
  /** @type {RefTargets[]} */
  const result = [];

  for (const target of targets) {
    const child = target.children.get(key);

    if (child) {
      result.push(child);
    }
  }

  return result;
}

/**
 * Keeps the parts of a value that is not a schema that `$ref`s point into.
 * @template T
 * @param {T} value value
 * @param {RefTargets[]} targets targets in the value
 * @param {Set<string>} keywords validation keywords
 * @param {RefTargets} documentTargets targets of a whole document, for a schema with an `$id`
 * @returns {T} the parts of the value
 */
function keepRefTargets(value, targets, keywords, documentTargets) {
  if (targets.some((target) => target.target)) {
    // `stripAnnotations` and this one call each other
    // eslint-disable-next-line no-use-before-define
    return stripAnnotations(value, keywords, documentTargets, targets);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const node = /** @type {Record<string, unknown>} */ (value);

  /** @type {Record<string, unknown>} */
  const result = Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (/** @type {unknown} */ ([]))
    : {};

  for (const key of Object.keys(value)) {
    const inner = childTargets(targets, key);

    if (inner.length > 0) {
      result[key] = keepRefTargets(node[key], inner, keywords, documentTargets);
    }
  }

  // Ajv resolves a JSON pointer against the `$id`s it passes through
  if (!Array.isArray(value) && typeof node.$id === "string") {
    result.$id = node.$id;
  }

  return /** @type {T} */ (result);
}

/**
 * Removes every keyword that does not validate, i.e. `title`, `description` and `link`, unless a
 * `$ref` points into it, i.e. `#/components/Name`.
 *
 * WHY: the generated code embeds the parts of the schema its error objects point to, so the
 * annotations would only make the module bigger and slower to load.
 * @template T
 * @param {T} schema schema
 * @param {Set<string>} keywords validation keywords
 * @param {RefTargets} documentTargets the JSON pointers `$ref`s point to
 * @param {RefTargets[]=} parentTargets targets in this schema, from the documents it is in
 * @returns {T} schema without the annotations
 */
function stripAnnotations(
  schema,
  keywords,
  documentTargets,
  parentTargets = [documentTargets],
) {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    return schema;
  }

  const node = /** @type {Record<string, unknown>} */ (schema);

  // A schema with an `$id` is a document of its own, its `$ref`s point from its root
  const targets =
    typeof node.$id === "string" &&
    !node.$id.startsWith("#") &&
    !parentTargets.includes(documentTargets)
      ? [...parentTargets, documentTargets]
      : parentTargets;

  /** @type {Record<string, unknown>} */
  const result = {};

  for (const key of Object.keys(schema)) {
    const value = node[key];
    const inner = childTargets(targets, key);

    if (!keywords.has(key)) {
      if (inner.length > 0) {
        result[key] = keepRefTargets(value, inner, keywords, documentTargets);
      }

      continue;
    }

    if (SCHEMA_ARRAY_KEYWORDS.includes(key) && Array.isArray(value)) {
      result[key] = value.map((item, index) =>
        stripAnnotations(
          item,
          keywords,
          documentTargets,
          childTargets(inner, String(index)),
        ),
      );
    } else if (SCHEMA_KEYWORDS.includes(key)) {
      result[key] = stripAnnotations(value, keywords, documentTargets, inner);
    } else if (
      SCHEMA_MAP_KEYWORDS.includes(key) &&
      value &&
      typeof value === "object"
    ) {
      /** @type {Record<string, unknown>} */
      const map = {};
      const schemas = /** @type {Record<string, unknown>} */ (value);

      for (const name of Object.keys(schemas)) {
        // A `dependencies` entry is either a schema or an array of property names
        map[name] = Array.isArray(schemas[name])
          ? schemas[name]
          : stripAnnotations(
              schemas[name],
              keywords,
              documentTargets,
              childTargets(inner, name),
            );
      }

      result[key] = map;
    } else if (key === "undefinedAsNull") {
      // Decided on the whole schema, the keys stripped here can make it not accept `null`
      result[key] =
        Boolean(value) &&
        require("./keywords/undefinedAsNull").acceptsNull(schema);
    } else {
      result[key] = value;
    }
  }

  return /** @type {T} */ (result);
}

/**
 * Loads the schema an external `$ref` points to, when it points to a file.
 * @param {string} uri absolute URI of the schema
 * @returns {Promise<AnySchemaObject>} schema
 */
async function loadFileSchema(uri) {
  if (!uri.startsWith("file:")) {
    throw new Error(
      `Cannot load the schema "${uri}", pass a \`loadSchema\` option to load it`,
    );
  }

  const { readFileSync } = require("fs");
  const { fileURLToPath } = require("url");

  return /** @type {AnySchemaObject} */ (
    require("./util/json").default(readFileSync(fileURLToPath(uri), "utf8"))
  );
}

/**
 * WHY: a check only says whether a value is valid, so the error objects ajv still builds are dead
 * weight, and the code is loaded on every start of the tool that ships it - for webpack's own options
 * that halves the size of the module and the time it takes to load.
 * @param {string} code generated code
 * @param {boolean} esm whether the code is an ES module
 * @returns {Promise<string>} code without error objects, minified
 */
async function minify(code, esm) {
  /** @type {(code: string, options: Record<string, unknown>) => Promise<string> | string} */
  let minifyWith;

  // webpack's own minifier, which writes what terser writes without loading it - the packages
  // shipping a check already have webpack. A bundler that bundles `schema-utils` must neither
  // bundle webpack nor warn about a request it cannot resolve, so webpack is loaded with Node.js's
  // own `require`: the one webpack keeps as `__non_webpack_require__` inside a webpack bundle, and
  // `module.require` through an alias of `module` outside one.
  /* global __non_webpack_require__ */
  // prettier-ignore
  // @ts-expect-error a free variable only a webpack bundle defines
  const nodeRequire = typeof __non_webpack_require__ === "function" ? __non_webpack_require__ : undefined;
  const self = module;

  try {
    const { syntax } = (nodeRequire || self.require.bind(self))(
      "webpack",
    ).javascript;

    if (syntax.SourceProcessor) {
      // One `SourceProcessor` run reads, compresses, mangles and prints it.
      const processor = new syntax.SourceProcessor();

      // webpack 5.114.3 and later compress and mangle in plugins, and only
      // print without them; earlier versions do both by the options alone.
      if (syntax.compressionPlugin && syntax.manglePlugin) {
        processor.use(syntax.compressionPlugin).use(syntax.manglePlugin);
      }

      minifyWith = (source, options) =>
        processor.process(source, {
          ...options,
          sourceType: esm ? "module" : "script",
          mode: "minify",
        }).code;
    } else {
      // TODO in the next major release: require the webpack whose `SourceProcessor` minifies and drop `printer.load()`
      const minifier = await syntax.printer.load();

      minifyWith = async (source, options) =>
        /** @type {string} */ ((await minifier.minify(source, options)).code);
    }
  } catch (err) {
    throw new Error(
      "Install webpack 5.112.0 or later to minify a precompiled check",
      { cause: err },
    );
  }

  // Only an error object ajv assigns, never a string or regex of the schema that merely looks like
  // one: `= {instancePath:instancePath+…,schemaPath:"…",keyword:"…",` loses all but its `params`
  const stripped = code.replace(
    /(=\s*\[?)\{instancePath(?::instancePath\b[^{}]*?)?,schemaPath:"(?:[^"\\]|\\.)*",keyword:"\w+",/g,
    "$1{",
  );

  return minifyWith(stripped, {
    compress: { passes: 3 },
    mangle: true,
    ecma: 2015,
    module: esm,
    toplevel: true,
  });
}

/**
 * @typedef {object} PrecompileOptions
 * @property {((uri: string) => Promise<AnySchemaObject>)=} loadSchema loads a schema an external `$ref` points to
 * @property {boolean=} esm generate an ES module instead of a CommonJS one
 * @property {boolean=} minify drop the error objects a check never reports and minify the code with webpack's minifier, which needs webpack 5.112.0 or later installed
 */

/**
 * Compiles a schema into the source of a module that exports a check for it, CommonJS unless
 * `esm` is set.
 * @param {Schema} schema schema
 * @param {PrecompileOptions=} options options
 * @returns {Promise<string>} source of the module
 */
async function precompile(schema, options = {}) {
  const Ajv = require("ajv").default;
  const standaloneCode = require("ajv/dist/standalone").default;
  const ajvKeywords = require("ajv-keywords").default;
  const addFormats = require("./util/formats").default;
  const { Name, _ } = require("ajv");

  const esm = Boolean(options.esm);

  // The same options as the full validation in `validate.js`, without the ones that only shape
  // the errors - a check only says whether the value is valid. `allErrors` too: without it a
  // branch of an `anyOf` stops at its first failing keyword, before `undefinedAsNull` sets a value
  // the next branch sees, so the check could accept a value the full validation rejects. A valid
  // value runs the same code either way.
  const createAjv = () => {
    const ajv = new Ajv({
      strict: false,
      allErrors: true,
      $data: true,
      messages: false,
      code: {
        source: true,
        optimize: true,
        esm,
        formats: esm
          ? _`${new Name(RUNTIME_BINDING)}.formats`
          : _`require(${RUNTIME}).formats`,
      },
    });

    ajvKeywords(ajv, ["patternRequired"]);
    addFormats(ajv);

    const addLimitKeyword = require("./keywords/limit").default;

    addLimitKeyword(ajv);
    addKeywords(ajv, Boolean(options.minify));

    return ajv;
  };

  const ajv = createAjv();

  const keywords = new Set([
    ...Object.keys(ajv.RULES.all),
    ...STRUCTURE_KEYWORDS,
  ]);
  const loadSchema = options.loadSchema || loadFileSchema;
  /** @type {string[]} */
  const loaded = [];

  // Every pointer of every schema, a `$ref` in one file can point into another one
  const refTargets = collectRefTargets(schema, createRefTargets());
  /** @type {Map<string, Promise<AnySchemaObject>>} */
  const schemas = new Map();
  /**
   * @param {string} uri absolute URI of the schema
   * @returns {Promise<AnySchemaObject>} schema
   */
  const loadOnce = (uri) => {
    let loadedSchema = schemas.get(uri);

    if (!loadedSchema) {
      loadedSchema = loadSchema(uri);
      schemas.set(uri, loadedSchema);
    }

    return loadedSchema;
  };

  // A file loaded later can point into one loaded before, which is stripped by then, so every
  // file is loaded with the schemas as they are first, to know every pointer before stripping
  const discoveryAjv = createAjv();

  discoveryAjv.opts.loadSchema = async (uri) => {
    const loadedSchema = await loadOnce(uri);

    collectRefTargets(loadedSchema, refTargets);

    return loadedSchema;
  };

  await discoveryAjv.compileAsync(schema);

  ajv.opts.loadSchema = async (uri) => {
    loaded.push(uri);

    return stripAnnotations(await loadOnce(uri), keywords, refTargets);
  };

  const validate = await ajv.compileAsync(
    stripAnnotations(schema, keywords, refTargets),
  );

  let code = useRuntime(
    standaloneCode(ajv, validate),
    esm,
    Boolean(options.minify),
  );

  // The `$id` of a schema read from a file is its absolute URL, which ends up in the code, so the
  // URLs of the schemas are made relative to the schema for the generated file to be the same on
  // every machine - only those, a value in the schema can be a `file:` URL too
  const { $id } = /** @type {AnySchemaObject} */ (schema);

  if (typeof $id === "string" && $id.startsWith("file:")) {
    const { fileURLToPath } = require("url");
    const path = require("path");

    const dir = path.dirname(fileURLToPath($id));
    const urls = [$id, ...loaded]
      .filter((url) => url.startsWith("file:"))
      // A longer URL first, it can start with a shorter one
      .sort((a, b) => b.length - a.length);

    for (const url of urls) {
      // The URL is in a string, or in the `sourceURL` comment, of the code, its path is put there
      // escaped, a file name can have a `"` or a `\` in it
      const relativePath = JSON.stringify(
        path.relative(dir, fileURLToPath(url)).replace(/\\/g, "/"),
      ).slice(1, -1);

      code = code.split(url).join(relativePath);
    }
  }

  if (esm && code.includes(`${RUNTIME_BINDING}.`)) {
    code = `import ${RUNTIME_BINDING} from ${JSON.stringify(RUNTIME_MODULE)};\n${code}`;
  }

  if (options.minify) {
    code = await minify(code, esm);
  }

  return `/* eslint-disable */
// @ts-nocheck
/*
 * This file was automatically generated by "schema-utils".
 * DO NOT MODIFY BY HAND.
 */
${code}`;
}

export default precompile;
