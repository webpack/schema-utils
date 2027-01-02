import memoize from "./util/memorize";

// The declarations of this module have always exported these types, keep them for deep imports
/* eslint-disable webpack/prefer-import-tag */
/** @typedef {import("json-schema").JSONSchema6} JSONSchema6 */
/** @typedef {import("json-schema").JSONSchema7} JSONSchema7 */
/** @typedef {import("./validate").Schema} Schema */
/** @typedef {import("./validate").ValidationErrorConfiguration} ValidationErrorConfiguration */
/** @typedef {import("./validate").PostFormatter} PostFormatter */
/** @typedef {import("./validate").SchemaUtilErrorObject} SchemaUtilErrorObject */
/* eslint-enable webpack/prefer-import-tag */

/** @enum {number} */
const SPECIFICITY = {
  type: 1,
  not: 1,
  oneOf: 1,
  anyOf: 1,
  if: 1,
  enum: 1,
  const: 1,
  instanceof: 1,
  required: 2,
  pattern: 2,
  patternRequired: 2,
  format: 2,
  formatMinimum: 2,
  formatMaximum: 2,
  minimum: 2,
  exclusiveMinimum: 2,
  maximum: 2,
  exclusiveMaximum: 2,
  multipleOf: 2,
  uniqueItems: 2,
  contains: 2,
  minLength: 2,
  maxLength: 2,
  minItems: 2,
  maxItems: 2,
  minProperties: 2,
  maxProperties: 2,
  dependencies: 2,
  propertyNames: 2,
  additionalItems: 2,
  additionalProperties: 2,
  absolutePath: 2,
};

const IS_NUMERIC = /^-?\d+$/;

/**
 * @param {string} value value
 * @returns {boolean} true when is number, otherwise false
 */
function isNumeric(value) {
  return IS_NUMERIC.test(value);
}

/**
 * @param {SchemaUtilErrorObject[]} array array of error objects
 * @param {(item: SchemaUtilErrorObject) => number} fn function
 * @returns {SchemaUtilErrorObject[]} filtered max
 */
function filterMax(array, fn) {
  const evaluatedMax = array.reduce((max, item) => Math.max(max, fn(item)), 0);

  return array.filter((item) => fn(item) === evaluatedMax);
}

/**
 * @param {object} obj object
 * @param {PropertyKey} key key
 * @returns {boolean} true when the object has the key as its own property
 */
function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/**
 * @param {unknown} value value
 * @param {unknown[]} ancestors objects the replacer is currently nested in
 * @returns {string} stringified value
 */
function stringifyWithReplacer(value, ancestors) {
  return JSON.stringify(
    value,
    /**
     * @this {unknown}
     * @param {string} key key
     * @param {unknown} item item
     * @returns {unknown} replaced item
     */
    function replacer(key, item) {
      if (typeof item === "bigint") {
        return `${item}n`;
      }

      if (typeof item !== "object" || item === null) {
        return item;
      }

      // `this` is the object holding `item`, everything above it in the stack is not an ancestor
      while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
        ancestors.pop();
      }

      if (ancestors.includes(item)) {
        return "[Circular]";
      }

      ancestors.push(item);

      return item;
    },
    2,
  );
}

/**
 * `JSON.stringify` that does not throw on a circular structure or a bigint, the data an error
 * carries is anything the user passed.
 * @param {unknown} value value
 * @returns {string} stringified value
 */
function safeStringify(value) {
  /** @type {unknown[]} */
  const ancestors = [];

  try {
    return stringifyWithReplacer(value, ancestors);
  } catch (_err) {
    // i.e. a boxed bigint, `Object(1n)`, which `JSON.stringify` unboxes after the replacer
    return '"[Unserializable]"';
  }
}

/**
 * Removes the children that format to a message an earlier child already
 * produced. A schema can reach the same failure through more than one branch.
 *
 * Only children at the same (formatted) instance path can produce the same message, so only those
 * are formatted - formatting every child of a large array would take a lot of time and memory.
 * @param {SchemaUtilErrorObject[]} children children
 * @param {(error: SchemaUtilErrorObject) => string} getPath formats the instance path of one child
 * @param {(error: SchemaUtilErrorObject) => string} format formats one child
 * @returns {SchemaUtilErrorObject[]} children without the duplicates
 */
function filterDuplicateChildren(children, getPath, format) {
  if (children.length < 2) {
    return children;
  }

  // Positions, not error objects, the same object can be passed twice
  /** @type {Map<string, number[]>} */
  const byPath = new Map();

  for (let i = 0; i < children.length; i++) {
    const path = getPath(children[i]);
    const group = byPath.get(path);

    if (group) {
      group.push(i);
    } else {
      byPath.set(path, [i]);
    }
  }

  if (byPath.size === children.length) {
    return children;
  }

  /** @type {Set<number>} */
  const duplicates = new Set();

  for (const group of byPath.values()) {
    if (group.length < 2) {
      continue;
    }

    /** @type {Set<string>} */
    const seen = new Set();

    for (const index of group) {
      const message = format(children[index]);

      if (seen.has(message)) {
        duplicates.add(index);
      } else {
        seen.add(message);
      }
    }
  }

  return duplicates.size === 0
    ? children
    : children.filter((child, index) => !duplicates.has(index));
}

/**
 * @param {SchemaUtilErrorObject[]} children children
 * @returns {SchemaUtilErrorObject[]} filtered children
 */
function filterChildren(children) {
  let newChildren = children;

  newChildren = filterMax(
    newChildren,
    /**
     * @param {SchemaUtilErrorObject} error error object
     * @returns {number} result
     */
    (error) => (error.instancePath ? error.instancePath.length : 0),
  );
  newChildren = filterMax(
    newChildren,
    /**
     * @param {SchemaUtilErrorObject} error error object
     * @returns {number} result
     */
    (error) =>
      SPECIFICITY[/** @type {keyof typeof SPECIFICITY} */ (error.keyword)] || 2,
  );

  return newChildren;
}

/**
 * Extracts all refs from schema
 * @param {SchemaUtilErrorObject} error error object
 * @returns {string[]} extracted refs
 */
function extractRefs(error) {
  const { schema } = error;

  if (!Array.isArray(schema)) {
    return [];
  }

  return schema.map(({ $ref }) => $ref).filter(Boolean);
}

/**
 * An `anyOf` or `oneOf` error whose children are looked for, with the refs of its branches.
 * @typedef {object} ParentError
 * @property {SchemaUtilErrorObject} error error
 * @property {string[]} refs refs of the branches, extracted once
 */

/**
 * @param {SchemaUtilErrorObject} error `anyOf` or `oneOf` error
 * @returns {ParentError} parent
 */
function toParentError(error) {
  return { error, refs: extractRefs(error) };
}

/**
 * @param {SchemaUtilErrorObject} child child
 * @param {ParentError} parent `anyOf` or `oneOf` error
 * @returns {boolean} true when `child` is reported by a branch of `parent`
 */
function isChildOf(child, parent) {
  // Only the deepest errors are left by `filterChildren`, so a branch of `parent` reports its
  // error at the very same instance path, while an error at another one is of a sibling item
  if (child.instancePath !== parent.error.instancePath) {
    return false;
  }

  if (child.schemaPath.startsWith(parent.error.schemaPath)) {
    return true;
  }

  return parent.refs.some((ref) => child.schemaPath.startsWith(ref));
}

/**
 * Find all children errors
 *
 * The errors of the branches are reported right before the `anyOf` or `oneOf` error, so they are
 * looked for backwards, skipping over the branches of nested `anyOf` and `oneOf` errors. A loop
 * instead of recursion, the nesting can be as deep as the list of errors is long.
 * @param {SchemaUtilErrorObject[]} children children
 * @param {number} end index of the `anyOf` or `oneOf` error, its children are looked for in `children[0..end - 1]`
 * @returns {number} returns index of first child
 */
function findAllChildren(children, end) {
  /** @type {ParentError[]} */
  const parents = [toParentError(children[end])];
  let i = end - 1;

  while (i > -1) {
    const child = children[i];

    // The child is not part of the innermost parent anymore, so that one is complete
    while (
      parents.length > 0 &&
      !isChildOf(child, parents[parents.length - 1])
    ) {
      parents.pop();
    }

    if (parents.length === 0) {
      break;
    }

    if (child.keyword === "anyOf" || child.keyword === "oneOf") {
      parents.push(toParentError(child));
    }

    i -= 1;
  }

  return i + 1;
}

/**
 * Groups children by their first level parent (assuming that error is root)
 * @param {SchemaUtilErrorObject[]} children children
 * @returns {SchemaUtilErrorObject[]} grouped children
 */
function groupChildrenByFirstChild(children) {
  const result = [];
  let i = children.length - 1;

  while (i > 0) {
    const child = children[i];

    if (child.keyword === "anyOf" || child.keyword === "oneOf") {
      const childrenStart = findAllChildren(children, i);

      if (childrenStart !== i) {
        result.push({ ...child, children: children.slice(childrenStart, i) });
        i = childrenStart;
      } else {
        result.push(child);
      }
    } else {
      result.push(child);
    }

    i -= 1;
  }

  if (i === 0) {
    result.push(children[i]);
  }

  return result.reverse();
}

/**
 * Indents every line of `str` but the first one, a trailing new line is left alone.
 * @param {string} str string
 * @param {string} prefix prefix
 * @returns {string} string with indent and prefix
 */
function indent(str, prefix) {
  const firstNewLine = str.indexOf("\n");

  // Most formatted errors are a single line
  if (firstNewLine === -1 || firstNewLine === str.length - 1) {
    return str;
  }

  const separator = `\n${prefix}`;

  return str.charCodeAt(str.length - 1) === 10 /* \n */
    ? `${str.slice(0, -1).split("\n").join(separator)}\n`
    : str.split("\n").join(separator);
}

// A list of errors longer than this is not readable anyway and formatting it can take a lot of
// memory, i.e. a configuration with 200000 invalid values used to produce a 20MB long message
const MAX_LISTED_ERRORS = 100;

/**
 * Formats a list of errors, listing at most `MAX_LISTED_ERRORS` of them and only counting the rest.
 * @param {SchemaUtilErrorObject[]} errors errors
 * @param {string} bullet marker put in front of every entry
 * @param {(error: SchemaUtilErrorObject) => string} format formats a single error
 * @returns {string} formatted list of errors
 */
function formatErrorList(errors, bullet, format) {
  const listed = Math.min(errors.length, MAX_LISTED_ERRORS);
  /** @type {string[]} */
  const lines = [];

  for (let i = 0; i < listed; i++) {
    lines.push(`${bullet}${indent(format(errors[i]), " ".repeat(3))}`);
  }

  const rest = errors.length - listed;

  if (rest > 0) {
    lines.push(`${bullet}and ${rest} more error${rest > 1 ? "s" : ""}`);
  }

  return lines.join("\n");
}

/**
 * @param {Schema} schema schema
 * @returns {schema is (Schema & { not: Schema })} true when `not` in schema, otherwise false
 */
function hasNotInSchema(schema) {
  return Boolean(schema.not);
}

/**
 * @param {Schema} schema schema
 * @returns {Schema} first typed schema
 */
function findFirstTypedSchema(schema) {
  let current = schema;
  /** @type {Set<Schema>} */
  const seen = new Set();

  // A `not` can point back to a schema it is in
  while (hasNotInSchema(current) && !seen.has(current)) {
    seen.add(current);
    current = /** @type {Schema} */ (current.not);
  }

  return current;
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when schema type is number, otherwise false
 */
function likeNumber(schema) {
  return (
    schema.type === "number" ||
    typeof schema.minimum !== "undefined" ||
    typeof schema.exclusiveMinimum !== "undefined" ||
    typeof schema.maximum !== "undefined" ||
    typeof schema.exclusiveMaximum !== "undefined" ||
    typeof schema.multipleOf !== "undefined"
  );
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when schema type is integer, otherwise false
 */
function likeInteger(schema) {
  return (
    schema.type === "integer" ||
    typeof schema.minimum !== "undefined" ||
    typeof schema.exclusiveMinimum !== "undefined" ||
    typeof schema.maximum !== "undefined" ||
    typeof schema.exclusiveMaximum !== "undefined" ||
    typeof schema.multipleOf !== "undefined"
  );
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when schema type is string, otherwise false
 */
function likeString(schema) {
  return (
    schema.type === "string" ||
    typeof schema.minLength !== "undefined" ||
    typeof schema.maxLength !== "undefined" ||
    typeof schema.pattern !== "undefined" ||
    typeof schema.format !== "undefined" ||
    typeof schema.formatMinimum !== "undefined" ||
    typeof schema.formatMaximum !== "undefined"
  );
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when null, otherwise false
 */
function likeNull(schema) {
  return schema.type === "null";
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when schema type is boolean, otherwise false
 */
function likeBoolean(schema) {
  return schema.type === "boolean";
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when can apply not, otherwise false
 */
function canApplyNot(schema) {
  const typedSchema = findFirstTypedSchema(schema);

  return (
    likeNumber(typedSchema) ||
    likeInteger(typedSchema) ||
    likeString(typedSchema) ||
    likeNull(typedSchema) ||
    likeBoolean(typedSchema)
  );
}

/**
 * @param {unknown} maybeObj maybe obj
 * @returns {boolean} true when value is object, otherwise false
 */
function isObject(maybeObj) {
  return (
    typeof maybeObj === "object" &&
    !Array.isArray(maybeObj) &&
    maybeObj !== null
  );
}

/**
 * @param {Schema} schema schema
 * @returns {boolean} true when schema type is array, otherwise false
 */
function likeArray(schema) {
  return (
    schema.type === "array" ||
    typeof schema.minItems === "number" ||
    typeof schema.maxItems === "number" ||
    typeof schema.uniqueItems !== "undefined" ||
    typeof schema.items !== "undefined" ||
    typeof schema.additionalItems !== "undefined" ||
    typeof schema.contains !== "undefined"
  );
}

/**
 * @param {Schema & { patternRequired?: string[] }} schema schema
 * @returns {boolean} true when schema type is object, otherwise false
 */
function likeObject(schema) {
  return (
    schema.type === "object" ||
    typeof schema.minProperties !== "undefined" ||
    typeof schema.maxProperties !== "undefined" ||
    typeof schema.required !== "undefined" ||
    typeof schema.properties !== "undefined" ||
    typeof schema.patternProperties !== "undefined" ||
    typeof schema.additionalProperties !== "undefined" ||
    typeof schema.dependencies !== "undefined" ||
    typeof schema.propertyNames !== "undefined" ||
    typeof schema.patternRequired !== "undefined"
  );
}

/**
 * @param {string} type type
 * @returns {string} article
 */
function getArticle(type) {
  if (/^[aeiou]/i.test(type)) {
    return "an";
  }

  return "a";
}

// The constraints a formatted type ends with, they are stated by the error on
// the property itself, so the summary of the shape does not repeat them
const TYPE_CONSTRAINTS_REGEXP = /\s*\([^()]*\)$/;
// A type that is more than a name: a union, an object or an array
const COMPOSITE_TYPE_REGEXP = /[{}[\]()|\n]/;
const MAX_LEAF_TYPE_LENGTH = 24;
// The width the listed types of an object have to fit in
const MAX_TYPED_STRUCTURE_LENGTH = 120;

/**
 * Names the type of a property shortly enough to sit next to the property name.
 * A composite type is left out, it buries the property names it is listed with.
 * @param {string} type formatted type
 * @returns {string} the short name of the type, an empty string when it has none
 */
function getLeafTypeName(type) {
  const name = type.replace(TYPE_CONSTRAINTS_REGEXP, "");

  return name.length > 0 &&
    name.length <= MAX_LEAF_TYPE_LENGTH &&
    !COMPOSITE_TYPE_REGEXP.test(name)
    ? name
    : "";
}

// Keywords whose values are data, not schemas
const NON_SCHEMA_KEYWORDS = new Set([
  "enum",
  "const",
  "default",
  "examples",
  "required",
]);

// Keywords whose values are maps of schemas by name, the names are not keywords
const SCHEMA_MAP_KEYWORDS = new Set([
  "properties",
  "patternProperties",
  "definitions",
  "$defs",
  "dependencies",
  "dependentSchemas",
]);

// Every allOf part takes at least one character and " & ", so the type of a property made of more
// parts than this is longer than `MAX_LEAF_TYPE_LENGTH` and is not listed
const MAX_LEAF_TYPE_PARTS = 6;

const RELATIVE_BASE = "http://schema-utils.invalid/";

/**
 * @param {string} uri uri
 * @returns {string} uri without an empty fragment, `a.json#` and `a.json` are the same schema
 */
function stripEmptyFragment(uri) {
  return uri.endsWith("#") ? uri.slice(0, -1) : uri;
}

/**
 * @param {string} base base URI, can be empty
 * @param {string} uri URI, can be relative
 * @returns {string} resolved URI, `uri` itself when there is no absolute base to resolve it against
 */
function resolveUri(base, uri) {
  if (base.length === 0) {
    return uri;
  }

  try {
    // A relative base, i.e. `$id: "options.json"`, is resolved against a placeholder origin that
    // is taken off again, so `#item` against `options.json` is `options.json#item`, and the
    // leading slash of a root-relative base is kept, `/options.json` stays `/options.json`
    const resolved = new URL(uri, new URL(base, RELATIVE_BASE)).href;
    const prefix = base.startsWith("/")
      ? RELATIVE_BASE.slice(0, -1)
      : RELATIVE_BASE;

    return stripEmptyFragment(
      resolved.startsWith(prefix) ? resolved.slice(prefix.length) : resolved,
    );
  } catch (_err) {
    return uri;
  }
}

/**
 * @param {unknown} schema schema
 * @param {string} pointer JSON pointer, i.e. `/definitions/a~1b`
 * @returns {Schema | undefined} schema the pointer points to, undefined when there is none
 */
function getByPointer(schema, pointer) {
  let schemaPart = /** @type {Record<string, unknown>} */ (schema);

  for (const segment of pointer.slice(1).split("/")) {
    if (typeof schemaPart !== "object" || schemaPart === null) {
      return undefined;
    }

    // The fragment has been percent-decoded already
    const key = segment.replace(/~1/g, "/").replace(/~0/g, "~");

    if (!hasOwn(schemaPart, key)) {
      return undefined;
    }

    schemaPart = /** @type {Record<string, unknown>} */ (schemaPart[key]);
  }

  return /** @type {Schema} */ (schemaPart);
}

/**
 * @param {Schema=} schema schema
 * @returns {string} schema non types
 */
function getSchemaNonTypes(schema) {
  if (!schema) {
    return "";
  }

  if (!schema.type) {
    if (likeNumber(schema) || likeInteger(schema)) {
      return " | should be any non-number";
    }

    if (likeString(schema)) {
      return " | should be any non-string";
    }

    if (likeArray(schema)) {
      return " | should be any non-array";
    }

    if (likeObject(schema)) {
      return " | should be any non-object";
    }
  }

  return "";
}

/**
 * @param {string[]} hints hints
 * @returns {string} formatted hints
 */
function formatHints(hints) {
  return hints.length > 0 ? `(${hints.join(", ")})` : "";
}

const getUtilHints = memoize(() => require("./util/hints"));

/**
 * @param {Schema} schema schema
 * @param {boolean} logic logic
 * @returns {string[]} array of hints
 */
function getHints(schema, logic) {
  if (likeNumber(schema) || likeInteger(schema)) {
    const util = getUtilHints();

    return util.numberHints(schema, logic);
  } else if (likeString(schema)) {
    const util = getUtilHints();

    return util.stringHints(schema, logic);
  }

  return [];
}

class ValidationError extends Error {
  /**
   * @param {SchemaUtilErrorObject[]} errors array of error objects
   * @param {Schema} schema schema
   * @param {ValidationErrorConfiguration} configuration configuration
   */
  constructor(errors, schema, configuration = {}) {
    super();

    /** @type {string} */
    this.name = "ValidationError";
    /** @type {SchemaUtilErrorObject[]} */
    this.errors = errors;
    /** @type {Schema} */
    this.schema = schema;

    let headerNameFromSchema;
    let baseDataPathFromSchema;

    if (schema.title && (!configuration.name || !configuration.baseDataPath)) {
      const splittedTitleFromSchema = schema.title.match(/^(.+) (.+)$/);

      if (splittedTitleFromSchema) {
        if (!configuration.name) {
          [, headerNameFromSchema] = splittedTitleFromSchema;
        }

        if (!configuration.baseDataPath) {
          [, , baseDataPathFromSchema] = splittedTitleFromSchema;
        }
      }
    }

    /** @type {string} */
    this.headerName = configuration.name || headerNameFromSchema || "Object";
    /** @type {string} */
    this.baseDataPath =
      configuration.baseDataPath || baseDataPathFromSchema || "configuration";

    /** @type {PostFormatter | null} */
    this.postFormatter = configuration.postFormatter || null;

    /**
     * Formatted schemas, for `logic` true and false
     * @type {Map<Schema, [string | undefined, string | undefined]>}
     */
    this.formattedSchemas = new Map();
    /**
     * How many times a schema has been formatted as `(recursive)`
     * @type {number}
     */
    this.recursiveSchemas = 0;
    /** @type {{ ids: Map<string, Schema>, bases: Map<Schema, string> } | undefined} */
    this.schemaIndex = undefined;

    const header = `Invalid ${this.baseDataPath} object. ${
      this.headerName
    } has been initialized using ${getArticle(this.baseDataPath)} ${
      this.baseDataPath
    } object that does not match the API schema.\n`;

    /** @type {string} */
    this.message = `${header}${this.formatValidationErrors(errors)}`;
  }

  /**
   * The schemas with an `$id` or an `$anchor`, by every URI they can be referred to with, and the
   * URI of the document every schema is in, the base its `$ref` is resolved against.
   * @returns {{ ids: Map<string, Schema>, bases: Map<Schema, string> }} schemas by URI and URIs by schema
   */
  getSchemaIndex() {
    if (this.schemaIndex) {
      return this.schemaIndex;
    }

    /** @type {Map<string, Schema>} */
    const ids = new Map();
    /** @type {Map<Schema, string>} */
    const bases = new Map();
    /** @type {Set<unknown>} */
    const seen = new Set();
    /**
     * A node, the base URI of its parent and whether it is a map of schemas by name
     * @type {[Record<string, unknown>, string, boolean][]}
     */
    const stack = [
      [/** @type {Record<string, unknown>} */ (this.schema), "", false],
    ];

    /**
     * @param {string} key URI
     * @param {Schema} schema schema
     */
    const addId = (key, schema) => {
      if (!ids.has(key)) {
        ids.set(key, schema);
      }
    };

    while (stack.length > 0) {
      const [node, parentBase, isMap] =
        /** @type {[Record<string, unknown>, string, boolean]} */ (stack.pop());

      if (typeof node !== "object" || node === null || seen.has(node)) {
        continue;
      }

      seen.add(node);

      if (isMap || Array.isArray(node)) {
        for (const key of Object.keys(node)) {
          stack.push([
            /** @type {Record<string, unknown>} */ (node[key]),
            parentBase,
            false,
          ]);
        }

        continue;
      }

      let base = parentBase;
      const { $id, $anchor } = node;

      if (typeof $id === "string") {
        const id = stripEmptyFragment($id);

        base = resolveUri(parentBase, id);

        // `$id: "#name"` (draft-07) is an anchor, only known in its own document, see below
        if (id.charCodeAt(0) !== 35 /* # */) {
          addId(id, node);
        }

        addId(base, node);
      }

      // `$id: "#name"` (draft-07) names the schema, it does not start a new document
      const documentUri = base.replace(/#.*$/, "");

      // An anchor is only known with the URI of its document, a document without an `$id` (the
      // root) has an empty one, so a nested document cannot take over an anchor of the root
      if (typeof $anchor === "string") {
        addId(`${documentUri}#${$anchor}`, node);
      }

      if (!bases.has(node)) {
        bases.set(node, documentUri);
      }

      for (const key of Object.keys(node)) {
        // Values, not schemas, an object in them can look like one
        if (NON_SCHEMA_KEYWORDS.has(key)) {
          continue;
        }

        stack.push([
          /** @type {Record<string, unknown>} */ (node[key]),
          documentUri,
          SCHEMA_MAP_KEYWORDS.has(key),
        ]);
      }
    }

    this.schemaIndex = { ids, bases };

    return this.schemaIndex;
  }

  /**
   * Resolves a `$ref` of the schema: a JSON pointer, an anchor or the `$id` of a schema, with or
   * without a JSON pointer.
   * @param {string} ref ref
   * @param {Schema=} from schema with the `$ref`, it is resolved against the base URI of that one
   * @returns {Schema | boolean | undefined} schema, undefined when the ref cannot be resolved
   */
  getSchemaPart(ref, from) {
    const { ids, bases } = this.getSchemaIndex();
    const rootUri = /** @type {string} */ (bases.get(this.schema));
    const scope = (from && bases.get(from)) || rootUri;
    const hashIndex = ref.indexOf("#");
    const uri = hashIndex === -1 ? ref : ref.slice(0, hashIndex);
    const fragment = hashIndex === -1 ? "" : ref.slice(hashIndex + 1);

    let documentUri = scope;
    /** @type {Schema | undefined} */
    let document;

    if (uri.length > 0) {
      documentUri = resolveUri(scope, uri);
      document = ids.get(documentUri) || ids.get(uri);
    } else {
      document = scope === rootUri ? this.schema : ids.get(scope);
    }

    if (!document) {
      return undefined;
    }

    if (fragment.length === 0) {
      return document;
    }

    let decodedFragment;

    try {
      decodedFragment = decodeURIComponent(fragment);
    } catch (_err) {
      decodedFragment = fragment;
    }

    if (decodedFragment.charCodeAt(0) === 47 /* / */) {
      const target = getByPointer(document, decodedFragment);

      // A pointer can point at anything, i.e. `#/type` at a string, only a schema is one
      return typeof target === "boolean" ||
        (typeof target === "object" &&
          target !== null &&
          !Array.isArray(target))
        ? target
        : undefined;
    }

    // An anchor, `#name` with an `$id` (draft-07) or an `$anchor` (draft 2019-09), only in the
    // document of the ref
    const documentBase = bases.get(document);

    return ids.get(
      `${typeof documentBase === "string" ? documentBase : documentUri}#${decodedFragment}`,
    );
  }

  /**
   * Counts the parts the type of a schema is made of when they are joined by `&`, until there are
   * more than `MAX_LEAF_TYPE_PARTS`. A shared definition is counted every time it is reached, the
   * way it is formatted - two refs to the next definition at every level double the type.
   * @param {Schema | boolean} schema schema
   * @param {Set<Schema>} ancestors schemas the schema is nested in
   * @returns {number} amount of parts, more than `MAX_LEAF_TYPE_PARTS` when there are too many to count
   */
  countTypeParts(schema, ancestors = new Set()) {
    if (
      typeof schema !== "object" ||
      schema === null ||
      ancestors.has(schema)
    ) {
      return 1;
    }

    /** @type {(Schema | boolean)[]} */
    let parts;

    // The same order as in `formatSchema`
    if (hasNotInSchema(schema) && !likeObject(schema)) {
      parts = [schema.not];
    } else if (
      /** @type {Schema & { instanceof?: string }} */ (schema).instanceof ||
      schema.enum ||
      typeof schema.const !== "undefined"
    ) {
      return 1;
    } else if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
      const items = /** @type {Schema[]} */ (schema.oneOf || schema.anyOf);

      parts = items.length === 1 ? items : [];
    } else if (Array.isArray(schema.allOf)) {
      parts = /** @type {Schema[]} */ (schema.allOf);
    } else if (/** @type {JSONSchema7} */ (schema).if) {
      const {
        if: ifValue,
        then: thenValue,
        else: elseValue,
      } = /** @type {JSONSchema7} */ (schema);

      parts = /** @type {Schema[]} */ (
        [ifValue, thenValue, elseValue].filter(Boolean)
      );
    } else if (schema.$ref) {
      const inner = this.getSchemaPart(schema.$ref, schema);

      parts = inner && typeof inner === "object" ? [inner] : [];
    } else {
      return 1;
    }

    if (parts.length === 0) {
      return 1;
    }

    ancestors.add(schema);

    let count = 0;

    for (const part of parts) {
      count += this.countTypeParts(part, ancestors);

      if (count > MAX_LEAF_TYPE_PARTS) {
        break;
      }
    }

    ancestors.delete(schema);

    return count;
  }

  /**
   * Follows the `$ref` of a schema until it gets to one without, or to one it has already seen.
   * @param {Schema} schema schema
   * @returns {Schema} schema the refs lead to
   */
  resolveRefs(schema) {
    let schemaPart = schema;
    /** @type {Set<Schema>} */
    let seen;

    while (schemaPart.$ref) {
      const inner = this.getSchemaPart(schemaPart.$ref, schemaPart);

      if (!inner || typeof inner !== "object") {
        break;
      }

      // @ts-expect-error assigned before used
      seen = seen || new Set([schemaPart]);

      if (seen.has(inner)) {
        break;
      }

      seen.add(inner);
      schemaPart = inner;
    }

    return schemaPart;
  }

  /**
   * Whether a schema would be formatted to a composite type: an object, an array or a union. The
   * type of a property is only listed when it is not one, so the schema of a property does not
   * have to be formatted when it is - formatting every property of every object nested in an
   * object takes exponential time when the objects refer to the same definitions.
   * @param {Schema} schema schema
   * @param {Set<Schema>=} seen schemas already looked at
   * @returns {boolean} true when the formatted schema is composite
   */
  isCompositeSchema(schema, seen = new Set()) {
    if (typeof schema !== "object" || schema === null || seen.has(schema)) {
      return false;
    }

    seen.add(schema);

    // The same order as in `formatSchema`
    if (hasNotInSchema(schema) && !likeObject(schema)) {
      return this.isCompositeSchema(schema.not, seen);
    }

    if (
      /** @type {Schema & { instanceof?: string }} */ (schema).instanceof ||
      schema.enum ||
      typeof schema.const !== "undefined"
    ) {
      return false;
    }

    for (const keyword of /** @type {const} */ (["oneOf", "anyOf"])) {
      const items = schema[keyword];

      if (Array.isArray(items)) {
        return items.length > 1
          ? true
          : items.length === 1 &&
              this.isCompositeSchema(/** @type {Schema} */ (items[0]), seen);
      }
    }

    if (Array.isArray(schema.allOf)) {
      return schema.allOf.some((item) =>
        this.isCompositeSchema(/** @type {Schema} */ (item), seen),
      );
    }

    if (/** @type {JSONSchema7} */ (schema).if) {
      const {
        if: ifValue,
        then: thenValue,
        else: elseValue,
      } = /** @type {JSONSchema7} */ (schema);

      return [ifValue, thenValue, elseValue].some((item) =>
        this.isCompositeSchema(/** @type {Schema} */ (item), seen),
      );
    }

    if (schema.$ref) {
      const inner = this.getSchemaPart(schema.$ref, schema);

      return inner && typeof inner === "object"
        ? this.isCompositeSchema(inner, seen)
        : false;
    }

    if (
      likeNumber(schema) ||
      likeInteger(schema) ||
      likeString(schema) ||
      likeBoolean(schema)
    ) {
      return false;
    }

    return likeArray(schema) || likeObject(schema);
  }

  /**
   * @param {Schema} schema schema
   * @param {boolean} logic logic
   * @param {object[]} prevSchemas prev schemas
   * @returns {string} formatted schema
   */
  formatSchema(schema, logic = true, prevSchemas = []) {
    if (prevSchemas.includes(schema)) {
      this.recursiveSchemas += 1;

      return "(recursive)";
    }

    // A schema reached through more than one ref is formatted once, unless its text depends on
    // where it is reached from, which is only the case when it reaches a schema it is nested in
    const cached = this.formattedSchemas.get(schema);
    const cacheIndex = logic ? 0 : 1;

    if (cached && typeof cached[cacheIndex] === "string") {
      return /** @type {string} */ (cached[cacheIndex]);
    }

    const { recursiveSchemas } = this;
    const result = this.formatSchemaUncached(schema, logic, prevSchemas);

    if (recursiveSchemas === this.recursiveSchemas) {
      if (cached) {
        cached[cacheIndex] = result;
      } else {
        /** @type {[string | undefined, string | undefined]} */
        const entry = [undefined, undefined];

        entry[cacheIndex] = result;
        this.formattedSchemas.set(schema, entry);
      }
    }

    return result;
  }

  /**
   * @param {Schema} schema schema
   * @param {boolean} logic logic
   * @param {object[]} prevSchemas schemas `schema` is nested in
   * @returns {string} formatted schema
   */
  formatSchemaUncached(schema, logic, prevSchemas) {
    let newLogic = logic;
    const innerPrevSchemas = [...prevSchemas, schema];
    const formatInnerSchema =
      /**
       * @param {Schema} innerSchema inner schema
       * @returns {string} formatted schema
       */
      (innerSchema) =>
        this.formatSchema(innerSchema, newLogic, innerPrevSchemas);

    if (hasNotInSchema(schema) && !likeObject(schema)) {
      if (canApplyNot(schema.not)) {
        newLogic = !logic;

        return formatInnerSchema(schema.not);
      }

      const needApplyLogicHere = !schema.not.not;
      const prefix = logic ? "" : "non ";
      newLogic = !logic;

      return needApplyLogicHere
        ? prefix + formatInnerSchema(schema.not)
        : formatInnerSchema(schema.not);
    }

    if (
      /** @type {Schema & { instanceof: string | string[] }} */
      (schema).instanceof
    ) {
      const { instanceof: value } =
        /** @type {Schema & { instanceof: string | string[] }} */ (schema);

      const values = !Array.isArray(value) ? [value] : value;

      return values
        .map(
          /**
           * @param {string} item item
           * @returns {string} result
           */
          (item) => (item === "Function" ? "function" : item),
        )
        .join(" | ");
    }

    if (schema.enum && !Array.isArray(schema.enum)) {
      // `{ $data: "1/values" }`
      const { $data } = /** @type {{ $data?: string }} */ (schema.enum);

      return `one of the values of ${JSON.stringify($data)}`;
    }

    if (schema.enum) {
      const enumValues = /** @type {unknown[]} */ (schema.enum)
        .map((item) => {
          if (item === null && schema.undefinedAsNull) {
            return `${JSON.stringify(item)} | undefined`;
          }

          return JSON.stringify(item);
        })
        .join(" | ");

      return `${enumValues}`;
    }

    if (typeof schema.const !== "undefined") {
      return JSON.stringify(schema.const);
    }

    if (schema.oneOf) {
      return /** @type {Schema[]} */ (schema.oneOf)
        .map((item) => formatInnerSchema(item))
        .join(" | ");
    }

    if (schema.anyOf) {
      return /** @type {Schema[]} */ (schema.anyOf)
        .map((item) => formatInnerSchema(item))
        .join(" | ");
    }

    if (schema.allOf) {
      return /** @type {Schema[]} */ (schema.allOf)
        .map((item) => formatInnerSchema(item))
        .join(" & ");
    }

    if (/** @type {JSONSchema7} */ (schema).if) {
      const {
        if: ifValue,
        then: thenValue,
        else: elseValue,
      } = /** @type {JSONSchema7} */ (schema);

      return `${ifValue ? `if ${ifValue === true ? "true" : formatInnerSchema(ifValue)}` : ""}${
        thenValue
          ? ` then ${thenValue === true ? "true" : formatInnerSchema(thenValue)}`
          : ""
      }${elseValue ? ` else ${elseValue === true ? "true" : formatInnerSchema(elseValue)}` : ""}`;
    }

    if (schema.$ref) {
      const inner = this.getSchemaPart(schema.$ref, schema);

      return inner && typeof inner === "object"
        ? formatInnerSchema(inner)
        : JSON.stringify(schema.$ref);
    }

    if (likeNumber(schema) || likeInteger(schema)) {
      const [type, ...hints] = getHints(schema, logic);
      const str = `${type}${hints.length > 0 ? ` ${formatHints(hints)}` : ""}`;

      return logic
        ? str
        : hints.length > 0
          ? `non-${type} | ${str}`
          : `non-${type}`;
    }

    if (likeString(schema)) {
      const [type, ...hints] = getHints(schema, logic);
      const str = `${type}${hints.length > 0 ? ` ${formatHints(hints)}` : ""}`;

      return logic
        ? str
        : str === "string"
          ? "non-string"
          : `non-string | ${str}`;
    }

    if (likeBoolean(schema)) {
      return `${logic ? "" : "non-"}boolean`;
    }

    if (likeArray(schema)) {
      // not logic already applied in formatValidationError
      newLogic = true;
      const hints = [];

      if (typeof schema.minItems === "number") {
        hints.push(
          `should not have fewer than ${schema.minItems} item${
            schema.minItems > 1 ? "s" : ""
          }`,
        );
      }

      if (typeof schema.maxItems === "number") {
        hints.push(
          `should not have more than ${schema.maxItems} item${
            schema.maxItems > 1 ? "s" : ""
          }`,
        );
      }

      if (schema.uniqueItems) {
        hints.push("should not have duplicate items");
      }

      const hasAdditionalItems =
        typeof schema.additionalItems === "undefined" ||
        Boolean(schema.additionalItems);
      let items = "";

      if (schema.items) {
        if (Array.isArray(schema.items) && schema.items.length > 0) {
          items = `${
            /** @type {Schema[]} */ (schema.items)
              .map((item) => formatInnerSchema(item))
              .join(", ")
          }`;

          if (
            hasAdditionalItems &&
            schema.additionalItems &&
            isObject(schema.additionalItems) &&
            Object.keys(schema.additionalItems).length > 0
          ) {
            hints.push(
              `additional items should be ${
                schema.additionalItems === true
                  ? "added"
                  : formatInnerSchema(schema.additionalItems)
              }`,
            );
          }
        } else if (
          schema.items &&
          Object.keys(schema.items).length > 0 &&
          schema.items !== true
        ) {
          // "additionalItems" is ignored
          items = `${formatInnerSchema(schema.items)}`;
        } else {
          // Fallback for empty `items` value
          items = "any";
        }
      } else {
        // "additionalItems" is ignored
        items = "any";
      }

      if (schema.contains && Object.keys(schema.contains).length > 0) {
        hints.push(
          `should contains at least one ${formatInnerSchema(
            schema.contains,
          )} item`,
        );
      }

      return `[${items}${hasAdditionalItems ? ", ..." : ""}]${
        hints.length > 0 ? ` (${hints.join(", ")})` : ""
      }`;
    }

    if (likeObject(schema)) {
      // not logic already applied in formatValidationError
      newLogic = true;
      const hints = [];

      if (typeof schema.minProperties === "number") {
        hints.push(
          `should not have fewer than ${schema.minProperties} ${
            schema.minProperties > 1 ? "properties" : "property"
          }`,
        );
      }

      if (typeof schema.maxProperties === "number") {
        hints.push(
          `should not have more than ${schema.maxProperties} ${
            schema.minProperties && schema.minProperties > 1
              ? "properties"
              : "property"
          }`,
        );
      }

      if (
        schema.patternProperties &&
        Object.keys(schema.patternProperties).length > 0
      ) {
        const patternProperties = Object.keys(schema.patternProperties);

        hints.push(
          `additional property names should match pattern${
            patternProperties.length > 1 ? "s" : ""
          } ${patternProperties
            .map((pattern) => JSON.stringify(pattern))
            .join(" | ")}`,
        );
      }

      const properties = isObject(schema.properties)
        ? Object.keys(/** @type {Record<string, Schema>} */ (schema.properties))
        : [];
      // Not an array with `$data`
      const required =
        /** @type {string[]} */
        (Array.isArray(schema.required) ? schema.required : []);
      const allProperties = [
        ...new Set(/** @type {string[]} */ ([...required, ...properties])),
      ];

      const namedProperties = allProperties.map((property) => {
        // Some properties need quotes, maybe we should add check
        const name = `${property}${required.includes(property) ? "" : "?"}`;
        const propertySchema =
          schema.properties && hasOwn(schema.properties, property)
            ? schema.properties[property]
            : undefined;
        const type =
          propertySchema &&
          typeof propertySchema === "object" &&
          !this.isCompositeSchema(propertySchema) &&
          this.countTypeParts(propertySchema) <= MAX_LEAF_TYPE_PARTS
            ? getLeafTypeName(formatInnerSchema(propertySchema))
            : "";

        return { name, type };
      });

      const otherProperties =
        typeof schema.additionalProperties === "undefined" ||
        Boolean(schema.additionalProperties)
          ? [
              schema.additionalProperties &&
              isObject(schema.additionalProperties) &&
              schema.additionalProperties !== true
                ? `<key>: ${formatInnerSchema(schema.additionalProperties)}`
                : "…",
            ]
          : [];

      const typedStructure = [
        ...namedProperties.map(
          ({ name, type }) => `${name}${type ? `: ${type}` : ""}`,
        ),
        ...otherProperties,
      ].join(", ");
      // The types are only listed while the shape stays readable, an object with
      // that many properties is hard enough to read by the names alone
      const objectStructure =
        typedStructure.length <= MAX_TYPED_STRUCTURE_LENGTH
          ? typedStructure
          : [
              ...namedProperties.map(({ name }) => name),
              ...otherProperties,
            ].join(", ");

      const { dependencies, propertyNames, patternRequired } =
        /** @type {Schema & { patternRequired?: string[] }} */ (schema);

      if (dependencies) {
        for (const dependencyName of Object.keys(dependencies)) {
          const dependency = dependencies[dependencyName];

          if (Array.isArray(dependency)) {
            hints.push(
              `should have ${
                dependency.length > 1 ? "properties" : "property"
              } ${dependency
                .map((dep) => `'${dep}'`)
                .join(", ")} when property '${dependencyName}' is present`,
            );
          } else {
            hints.push(
              `should be valid according to the schema ${
                typeof dependency === "boolean"
                  ? `${dependency}`
                  : formatInnerSchema(dependency)
              } when property '${dependencyName}' is present`,
            );
          }
        }
      }

      if (propertyNames && Object.keys(propertyNames).length > 0) {
        hints.push(
          `each property name should match format ${JSON.stringify(
            schema.propertyNames.format,
          )}`,
        );
      }

      if (patternRequired && patternRequired.length > 0) {
        hints.push(
          `should have property matching pattern ${patternRequired.map(
            /**
             * @param {string} item item
             * @returns {string} stringified item
             */
            (item) => JSON.stringify(item),
          )}`,
        );
      }

      return `object {${objectStructure ? ` ${objectStructure} ` : ""}}${
        hints.length > 0 ? ` (${hints.join(", ")})` : ""
      }`;
    }

    if (likeNull(schema)) {
      return `${logic ? "" : "non-"}null`;
    }

    if (Array.isArray(schema.type)) {
      // not logic already applied in formatValidationError
      return `${schema.type.join(" | ")}`;
    }

    // Fallback for unknown keywords
    // not logic already applied in formatValidationError
    /* istanbul ignore next */
    return JSON.stringify(schema, null, 2);
  }

  /**
   * @param {Schema=} schemaPart schema part
   * @param {(boolean | string[])=} additionalPath additional path
   * @param {boolean=} needDot true when need dot
   * @param {boolean=} logic logic
   * @returns {string} schema part text
   */
  getSchemaPartText(schemaPart, additionalPath, needDot = false, logic = true) {
    if (!schemaPart) {
      return "";
    }

    if (Array.isArray(additionalPath)) {
      for (let i = 0; i < additionalPath.length; i++) {
        const key = additionalPath[i];
        /** @type {Schema | undefined} */
        const inner = hasOwn(schemaPart, key)
          ? schemaPart[/** @type {keyof Schema} */ (key)]
          : undefined;

        // `true` and `false` are schemas too
        if (
          typeof inner === "boolean" ||
          (typeof inner === "object" && inner !== null)
        ) {
          schemaPart = inner;
        } else {
          break;
        }
      }
    }

    schemaPart = this.resolveRefs(schemaPart);

    let schemaText = `${this.formatSchema(schemaPart, logic)}${
      needDot ? "." : ""
    }`;

    if (schemaPart.description) {
      schemaText += `\n-> ${schemaPart.description}`;
    }

    if (schemaPart.link) {
      schemaText += `\n-> Read more at ${schemaPart.link}`;
    }

    return schemaText;
  }

  /**
   * @param {Schema=} schemaPart schema part
   * @returns {string} schema part description
   */
  getSchemaPartDescription(schemaPart) {
    if (!schemaPart) {
      return "";
    }

    schemaPart = this.resolveRefs(schemaPart);

    let schemaText = "";

    if (schemaPart.description) {
      schemaText += `\n-> ${schemaPart.description}`;
    }

    if (schemaPart.link) {
      schemaText += `\n-> Read more at ${schemaPart.link}`;
    }

    return schemaText;
  }

  /**
   * @param {string} errorInstancePath instance path of an error, a JSON pointer
   * @returns {string} instance path for a message, i.e. `configuration.rules[0]`
   */
  formatInstancePath(errorInstancePath) {
    let instancePath = this.baseDataPath;

    for (const part of errorInstancePath.split("/")) {
      if (part.length === 0) {
        continue;
      }

      if (isNumeric(part)) {
        instancePath += `[${part}]`;
      } else if (part.charCodeAt(0) === 91 /* [ */) {
        instancePath += part;
      } else {
        instancePath += `.${part}`;
      }
    }

    return instancePath;
  }

  /**
   * @param {SchemaUtilErrorObject} error error object
   * @returns {string} formatted error object
   */
  formatValidationError(error) {
    const { keyword } = error;
    const instancePath = this.formatInstancePath(error.instancePath);

    switch (keyword) {
      case "type": {
        const { parentSchema, params } = error;

        switch (params.type) {
          case "number":
            return `${instancePath} should be a ${this.getSchemaPartText(
              parentSchema,
              false,
              true,
            )}`;
          case "integer":
            return `${instancePath} should be an ${this.getSchemaPartText(
              parentSchema,
              false,
              true,
            )}`;
          case "string": {
            const stringType = this.getSchemaPartText(
              parentSchema,
              false,
              true,
            );

            return `${instancePath} should be ${getArticle(stringType)} ${stringType}`;
          }
          case "boolean":
            return `${instancePath} should be a ${this.getSchemaPartText(
              parentSchema,
              false,
              true,
            )}`;
          case "array":
            return `${instancePath} should be an array:\n${this.getSchemaPartText(
              parentSchema,
            )}`;
          case "object":
            return `${instancePath} should be an object:\n${this.getSchemaPartText(
              parentSchema,
            )}`;
          case "null":
            return `${instancePath} should be a ${this.getSchemaPartText(
              parentSchema,
              false,
              true,
            )}`;
          default:
            return `${instancePath} should be:\n${this.getSchemaPartText(
              parentSchema,
            )}`;
        }
      }
      case "instanceof": {
        const { parentSchema } = error;

        return `${instancePath} should be an instance of ${this.getSchemaPartText(
          parentSchema,
          false,
          true,
        )}`;
      }
      case "pattern": {
        const { params, parentSchema } = error;
        const { pattern } = params;

        return `${instancePath} should match pattern ${JSON.stringify(
          pattern,
        )}${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "format": {
        const { params, parentSchema } = error;
        const { format } = params;

        return `${instancePath} should match format ${JSON.stringify(
          format,
        )}${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "formatMinimum":
      case "formatExclusiveMinimum":
      case "formatMaximum":
      case "formatExclusiveMaximum": {
        const { params, parentSchema } = error;
        const { comparison, limit } = params;

        return `${instancePath} should be ${comparison} ${JSON.stringify(
          limit,
        )}${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "minimum":
      case "maximum":
      case "exclusiveMinimum":
      case "exclusiveMaximum": {
        const { parentSchema, params } = error;
        const { comparison, limit } = params;
        const [, ...hints] = getHints(
          /** @type {Schema} */ (parentSchema),
          true,
        );

        if (hints.length === 0) {
          hints.push(`should be ${comparison} ${limit}`);
        }

        return `${instancePath} ${hints.join(" ")}${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "multipleOf": {
        const { params, parentSchema } = error;
        const { multipleOf } = params;

        return `${instancePath} should be multiple of ${multipleOf}${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "patternRequired": {
        const { params, parentSchema } = error;
        const { missingPattern } = params;

        return `${instancePath} should have property matching pattern ${JSON.stringify(
          missingPattern,
        )}${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "minLength": {
        const { params, parentSchema } = error;
        const { limit } = params;

        if (limit === 1) {
          return `${instancePath} should be a non-empty string${getSchemaNonTypes(
            parentSchema,
          )}.${this.getSchemaPartDescription(parentSchema)}`;
        }

        const length = limit - 1;

        return `${instancePath} should be longer than ${length} character${
          length > 1 ? "s" : ""
        }${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "minItems": {
        const { params, parentSchema } = error;
        const { limit } = params;

        if (limit === 1) {
          return `${instancePath} should be a non-empty array${getSchemaNonTypes(
            parentSchema,
          )}.${this.getSchemaPartDescription(parentSchema)}`;
        }

        return `${instancePath} should not have fewer than ${limit} items${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "minProperties": {
        const { params, parentSchema } = error;
        const { limit } = params;

        if (limit === 1) {
          return `${instancePath} should be a non-empty object${getSchemaNonTypes(
            parentSchema,
          )}.${this.getSchemaPartDescription(parentSchema)}`;
        }

        return `${instancePath} should not have fewer than ${limit} properties${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }

      case "maxLength": {
        const { params, parentSchema } = error;
        const { limit } = params;
        const max = limit + 1;

        return `${instancePath} should be shorter than ${max} character${
          max > 1 ? "s" : ""
        }${getSchemaNonTypes(parentSchema)}.${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      case "maxItems": {
        const { params, parentSchema } = error;
        const { limit } = params;

        return `${instancePath} should not have more than ${limit} items${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "maxProperties": {
        const { params, parentSchema } = error;
        const { limit } = params;

        return `${instancePath} should not have more than ${limit} properties${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "uniqueItems": {
        const { params, parentSchema } = error;
        const { i } = params;

        return `${instancePath} should not contain the item '${
          /** @type {{ data: unknown[] }} * */
          (error).data[i]
        }' twice${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "additionalItems": {
        const { params, parentSchema } = error;
        const { limit } = params;

        return `${instancePath} should not have more than ${limit} items${getSchemaNonTypes(
          parentSchema,
        )}. These items are valid:\n${this.getSchemaPartText(parentSchema)}`;
      }
      case "contains": {
        const { parentSchema } = error;

        return `${instancePath} should contains at least one ${this.getSchemaPartText(
          parentSchema,
          ["contains"],
        )} item${getSchemaNonTypes(parentSchema)}.`;
      }
      case "required": {
        const { parentSchema, params } = error;
        const missingProperty = params.missingProperty.replace(/^\./, "");
        const properties =
          parentSchema &&
          /** @type {Schema} */
          (parentSchema).properties;
        const hasProperty = Boolean(
          properties &&
          hasOwn(properties, missingProperty) &&
          properties[missingProperty],
        );

        return `${instancePath} misses the property '${missingProperty}'${getSchemaNonTypes(
          parentSchema,
        )}.${
          hasProperty
            ? ` Should be:\n${this.getSchemaPartText(parentSchema, [
                "properties",
                missingProperty,
              ])}`
            : this.getSchemaPartDescription(parentSchema)
        }`;
      }
      case "additionalProperties": {
        const { params, parentSchema } = error;
        const { additionalProperty } = params;

        return `${instancePath} has an unknown property '${additionalProperty}'${getSchemaNonTypes(
          parentSchema,
        )}. These properties are valid:\n${this.getSchemaPartText(
          parentSchema,
        )}`;
      }
      case "dependencies": {
        const { params, parentSchema } = error;
        const { property, deps } = params;
        const dependencies = deps
          .split(",")
          .map(
            /**
             * @param {string} dep dependency
             * @returns {string} normalized dependency
             */
            (dep) => `'${dep.trim()}'`,
          )
          .join(", ");

        return `${instancePath} should have properties ${dependencies} when property '${property}' is present${getSchemaNonTypes(
          parentSchema,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "propertyNames": {
        const { params, parentSchema, schema } = error;
        const { propertyName } = params;

        return `${instancePath} property name '${propertyName}' is invalid${getSchemaNonTypes(
          parentSchema,
        )}. Property names should be match format ${JSON.stringify(
          schema.format,
        )}.${this.getSchemaPartDescription(parentSchema)}`;
      }
      case "enum": {
        const { parentSchema } = error;
        const values =
          parentSchema && /** @type {Schema} */ (parentSchema).enum;

        if (values && values.length === 1) {
          return `${instancePath} should be ${this.getSchemaPartText(
            parentSchema,
            false,
            true,
          )}`;
        }

        return `${instancePath} should be one of these:\n${this.getSchemaPartText(
          parentSchema,
        )}`;
      }
      case "const": {
        const { parentSchema } = error;

        return `${instancePath} should be equal to constant ${this.getSchemaPartText(
          parentSchema,
          false,
          true,
        )}`;
      }
      case "not": {
        const postfix = likeObject(/** @type {Schema} */ (error.parentSchema))
          ? `\n${this.getSchemaPartText(error.parentSchema)}`
          : "";
        const schemaOutput = this.getSchemaPartText(
          error.schema,
          false,
          false,
          false,
        );

        if (canApplyNot(error.schema)) {
          return `${instancePath} should be any ${schemaOutput}${postfix}.`;
        }

        const { schema, parentSchema } = error;

        return `${instancePath} should not be ${this.getSchemaPartText(
          schema,
          false,
          true,
        )}${
          parentSchema && likeObject(parentSchema)
            ? `\n${this.getSchemaPartText(parentSchema)}`
            : ""
        }`;
      }
      case "oneOf":
      case "anyOf": {
        const { parentSchema, children } = error;

        if (children && children.length > 0) {
          if (error.schema.length === 1) {
            const lastChild = children[children.length - 1];
            const remainingChildren = children.slice(0, -1);

            return this.formatValidationError({
              ...lastChild,
              children: remainingChildren,
              parentSchema: {
                ...parentSchema,
                ...lastChild.parentSchema,
              },
            });
          }

          let filteredChildren = filterDuplicateChildren(
            filterChildren(children),
            (nestedError) => this.formatInstancePath(nestedError.instancePath),
            (nestedError) => this.formatValidationError(nestedError),
          );

          if (filteredChildren.length === 1) {
            return this.formatValidationError(filteredChildren[0]);
          }

          filteredChildren = groupChildrenByFirstChild(filteredChildren);

          return `${instancePath} should be one of these:\n${this.getSchemaPartText(
            parentSchema,
          )}\nDetails:\n${formatErrorList(
            filteredChildren,
            " * ",
            (nestedError) => this.formatValidationError(nestedError),
          )}`;
        }

        return `${instancePath} should be one of these:\n${this.getSchemaPartText(
          parentSchema,
        )}`;
      }
      case "if": {
        const { params, parentSchema } = error;
        const { failingKeyword } = params;

        return `${instancePath} should match "${failingKeyword}" schema:\n${this.getSchemaPartText(
          parentSchema,
          [failingKeyword],
        )}`;
      }
      case "$ref": {
        // Only reported when the precompiled check of a schema has told that the value is invalid
        const { params } = error;

        return `${instancePath} does not match the schema. It refers to the schema ${JSON.stringify(
          params.ref,
        )}, which cannot be loaded to tell what is wrong.`;
      }
      case "absolutePath": {
        const { message, parentSchema } = error;

        return `${instancePath}: ${message}${this.getSchemaPartDescription(
          parentSchema,
        )}`;
      }
      /* istanbul ignore next */
      default: {
        const { message, parentSchema } = error;
        const ErrorInJSON = safeStringify(error);

        // For `custom`, `false schema`, `$ref` keywords
        // Fallback for unknown keywords
        return `${instancePath} ${message} (${ErrorInJSON}).\n${this.getSchemaPartText(
          parentSchema,
          false,
        )}`;
      }
    }
  }

  /**
   * @param {SchemaUtilErrorObject[]} errors errors
   * @returns {string} formatted errors
   */
  formatValidationErrors(errors) {
    return formatErrorList(errors, " - ", (error) => {
      const formattedError = this.formatValidationError(error);

      return this.postFormatter
        ? this.postFormatter(formattedError, error)
        : formattedError;
    });
  }
}

export default ValidationError;
