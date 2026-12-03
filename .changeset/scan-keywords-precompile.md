---
"schema-utils": patch
---

Fix `$data` format limits, `absolutePath`, `undefinedAsNull` and `precompile`:

- A format limit (`formatMaximum`, …) with a `$data` format that is missing, unknown or named like `valueOf` is no longer always failed, and a precompiled check no longer throws a `TypeError` for such a name. A `formatExclusiveMaximum`/`formatExclusiveMinimum` whose `$data` is a boolean is a flag that makes `formatMaximum`/`formatMinimum` exclusive, as a literal `true` is, not a limit.
- `absolutePath` takes a Windows path from the root of the current drive (`\foo`) as absolute, and reports its errors in linear time instead of quadratic time in the amount of rejected paths.
- `undefinedAsNull` only writes `null` into the options for a schema with an `enum` that has `null` and nothing else that validates, so a failing branch of an `anyOf` no longer changes the value the next branch sees.
- A precompiled check is compiled with `allErrors` like the full validation, so it no longer accepts a value the full validation rejects. `precompile` keeps the `$ref` targets outside of `definitions`, `schema-utils precompile` resolves a relative `$id` against the schema file and reads a `package.json` or a schema with a byte order mark, and file names with a `"` no longer make the generated code invalid.
- `ValidationError` resolves an anchor in a schema with a relative `$id`, and shows a `true` or `false` schema of a missing required property.
