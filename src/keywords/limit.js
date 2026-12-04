// The declarations of this module have always exported these types, keep them for deep imports
/* eslint-disable webpack/prefer-import-tag */
/** @typedef {import("ajv").default} Ajv */
/** @typedef {import("ajv").Code} Code */
/** @typedef {import("ajv").Name} Name */
/** @typedef {import("ajv").KeywordErrorDefinition} KeywordErrorDefinition */
/** @typedef {import("ajv/dist/types").KeywordErrorCxt} KeywordErrorCxt */
/* eslint-enable webpack/prefer-import-tag */

/**
 * @param {Ajv} ajv ajv
 * @returns {Ajv} ajv with limit keyword
 */
function addLimitKeyword(ajv) {
  const { KeywordCxt, Name, _, nil, str } = require("ajv");

  /**
   * @param {Code | Name} nameOrCode name or code
   * @returns {Code | Name} name or code
   */
  function par(nameOrCode) {
    return nameOrCode instanceof Name ? nameOrCode : _`(${nameOrCode})`;
  }

  /**
   * @param {Code} op op
   * @returns {(xValue: Code, yValue: Code) => Code} code
   */
  function mappend(op) {
    return (xValue, yValue) =>
      xValue === nil
        ? yValue
        : yValue === nil
          ? xValue
          : _`${par(xValue)} ${op} ${par(yValue)}`;
  }

  const orCode = mappend(_`||`);

  // boolean OR (||) expression with the passed arguments
  /**
   * @param {...Code} args args
   * @returns {Code} code
   */
  function or(...args) {
    return args.reduce(orCode);
  }

  /**
   * @param {string | number} key key
   * @returns {Code} property
   */
  function getProperty(key) {
    return _`[${key}]`;
  }

  const keywords = {
    formatMaximum: { okStr: "<=", ok: _`<=`, fail: _`>` },
    formatMinimum: { okStr: ">=", ok: _`>=`, fail: _`<` },
    formatExclusiveMaximum: { okStr: "<", ok: _`<`, fail: _`>=` },
    formatExclusiveMinimum: { okStr: ">", ok: _`>`, fail: _`<=` },
  };

  /**
   * Boolean `formatExclusiveMaximum`/`formatExclusiveMinimum` (v3 style) are
   * flags which make the corresponding `formatMaximum`/`formatMinimum` exclusive.
   * @type {Record<string, "formatMaximum" | "formatMinimum">}
   */
  const exclusiveFlagFor = {
    formatExclusiveMaximum: "formatMaximum",
    formatExclusiveMinimum: "formatMinimum",
  };

  /** @type {Record<string, string>} */
  const inclusiveToExclusive = {
    formatMaximum: "formatExclusiveMaximum",
    formatMinimum: "formatExclusiveMinimum",
  };

  /**
   * @param {KeywordErrorCxt} cxt context
   * @returns {Code | number | string | boolean} limit code
   */
  function getLimitCode({ schemaCode, params }) {
    return typeof params.limit !== "undefined" ? params.limit : schemaCode;
  }

  /** @type {KeywordErrorDefinition} */
  const error = {
    message: (cxt) =>
      str`should be ${
        keywords[/** @type {keyof typeof keywords} */ (cxt.keyword)].okStr
      } ${getLimitCode(cxt)}`,
    params: (cxt) =>
      _`{comparison: ${
        keywords[/** @type {keyof typeof keywords} */ (cxt.keyword)].okStr
      }, limit: ${getLimitCode(cxt)}}`,
  };

  for (const keyword of Object.keys(keywords)) {
    ajv.addKeyword({
      keyword,
      type: "string",
      schemaType: [
        "string",
        keyword.startsWith("formatExclusive") ? "boolean" : "number",
      ],
      $data: true,
      error,
      code(cxt) {
        const { gen, data, schema, parentSchema, keyword, it } = cxt;
        const { opts, self } = it;
        if (!opts.validateFormats) return;

        /**
         * @param {string} name keyword
         * @returns {KeywordCxt} context of another keyword of the same schema
         */
        const getCxt = (name) =>
          new KeywordCxt(
            it,
            // eslint-disable-next-line jsdoc/reject-any-type
            /** @type {any} */
            (self.RULES.all[name]).definition,
            name,
          );

        /**
         * Same as `fail$data` does for `$data` keywords: skip a missing limit and fail a limit of
         * an invalid type.
         * @param {KeywordCxt} limitCxt context of the keyword with the limit
         * @param {Code} failCode fail code
         * @returns {Code} fail code with the checks of a `$data` limit
         */
        const checkLimit = (limitCxt, failCode) => {
          if (!limitCxt.$data) {
            return failCode;
          }

          const limit = limitCxt.schemaCode;

          return _`${limit} !== undefined && (${or(
            _`typeof ${limit} != "string" && typeof ${limit} != "number"`,
            failCode,
          )})`;
        };

        /**
         * @param {Name} fmt fmt
         * @param {Code | number | string | boolean} limit limit
         * @returns {Code} code
         */
        function compareCode(fmt, limit) {
          return _`${fmt}.compare(${data}, ${limit}) ${
            keywords[/** @type {keyof typeof keywords} */ (keyword)].fail
          } 0`;
        }

        /**
         * Wraps the whole fail code, i.e. to skip the check
         * @param {Code} failCode fail code
         * @returns {Code} fail code
         */
        let wrapFailCode = (failCode) => failCode;
        /** @type {(fmt: Name) => Code} */
        let limitFailCode = (fmt) =>
          compareCode(fmt, /** @type {Code} */ (cxt.schemaCode));

        const exclusiveSibling = inclusiveToExclusive[keyword];
        const inclusiveKeyword = exclusiveFlagFor[keyword];

        if (exclusiveSibling) {
          const flag = parentSchema[exclusiveSibling];

          // The inclusive check is performed by the exclusive keyword when it is used as a flag
          if (flag === true) {
            return;
          }

          if (
            typeof flag === "object" &&
            flag !== null &&
            typeof flag.$data === "string"
          ) {
            const flagCode = getCxt(exclusiveSibling).schemaCode;

            wrapFailCode = (failCode) =>
              _`${flagCode} !== true && (${failCode})`;
          }
        } else if (typeof schema === "boolean") {
          if (
            !schema ||
            typeof parentSchema[inclusiveKeyword] === "undefined"
          ) {
            return;
          }

          const limitCxt = getCxt(inclusiveKeyword);

          // A missing `$data` limit skips the whole check, the format checks included
          wrapFailCode = (failCode) => checkLimit(limitCxt, failCode);
          limitFailCode = (fmt) => compareCode(fmt, limitCxt.schemaCode);
          cxt.setParams({ limit: /** @type {Code} */ (limitCxt.schemaCode) });
        } else if (cxt.$data) {
          // `$data` can be a flag as well as a limit, it is only known when validating
          const value = /** @type {Code} */ (cxt.schemaCode);
          const limitCxt =
            typeof parentSchema[inclusiveKeyword] === "undefined"
              ? undefined
              : getCxt(inclusiveKeyword);

          const limit = limitCxt
            ? _`typeof ${value} == "boolean" ? ${limitCxt.schemaCode} : ${value}`
            : value;

          // A flag that turns the comparison off skips the whole check, the format checks included
          wrapFailCode = (failCode) =>
            _`typeof ${value} == "boolean" ? ${
              limitCxt
                ? _`${value} && (${checkLimit(limitCxt, failCode)})`
                : _`false`
            } : (${failCode})`;
          limitFailCode = (fmt) => compareCode(fmt, limit);

          if (limitCxt) {
            cxt.setParams({ limit });
          }
        }

        const fCxt = getCxt("format");

        /**
         * @returns {void}
         */
        function validate$DataFormat() {
          const fmts = gen.scopeValue("formats", {
            ref: self.formats,
            code: opts.code.formats,
          });
          const fmt = gen.const(
            "fmt",
            _`Object.prototype.hasOwnProperty.call(${fmts}, ${fCxt.schemaCode}) ? ${fmts}[${fCxt.schemaCode}] : undefined`,
          );

          // A missing or unknown format is not compared, like `format` does not check it
          cxt.fail$data(
            wrapFailCode(
              _`${fmt} !== undefined && ${fmt} !== true && (${or(
                _`typeof ${fmt} != "object"`,
                _`${fmt} instanceof RegExp`,
                _`typeof ${fmt}.compare != "function"`,
                limitFailCode(fmt),
              )})`,
            ),
          );
        }

        /**
         * @returns {void}
         */
        function validateFormat() {
          const format = fCxt.schema;
          const fmtDef = self.formats[format];

          if (!fmtDef || fmtDef === true) {
            return;
          }

          if (
            typeof fmtDef !== "object" ||
            fmtDef instanceof RegExp ||
            typeof fmtDef.compare !== "function"
          ) {
            throw new Error(
              `"${keyword}": format "${format}" does not define "compare" function`,
            );
          }

          const fmt = gen.scopeValue("formats", {
            key: format,
            ref: fmtDef,
            code: opts.code.formats
              ? _`${opts.code.formats}${getProperty(format)}`
              : undefined,
          });

          cxt.fail$data(wrapFailCode(limitFailCode(fmt)));
        }

        if (fCxt.$data) {
          validate$DataFormat();
        } else {
          validateFormat();
        }
      },
      dependencies: ["format"],
    });
  }

  return ajv;
}

export default addLimitKeyword;
