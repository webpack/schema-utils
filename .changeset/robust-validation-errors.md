---
"schema-utils": patch
---

Fix crashes, hangs and slow formatting of `ValidationError`, and `validate()` bugs with precompiled checks and `$id`:

- A recursive `items` or `additionalProperties` no longer overflows the stack, and a `$ref` to an anchor (`#name`, `$anchor`) or to the `$id` of a schema is resolved instead of hanging. In a self-referencing schema the recursion is now detected one level earlier, so `(recursive)` can appear where the schema used to be unrolled once more.
- The types of properties are named in linear time again, schemas reached through many refs are formatted once.
- Duplicate children of an `anyOf`/`oneOf` error are only looked for among errors at the same path, so a large invalid array no longer formats every error, and the errors of sibling items are no longer nested in each other (which overflowed the stack on long lists).
- A `required` name like `constructor`, an `enum` or `required` with `$data`, and a circular value under a `false` schema no longer throw a `TypeError`.
- `validate()` no longer throws when another schema object with the same `$id` was validated before, checks the holes of a sparse options array with a precompiled check, loads the files an external `$ref` of a precompiled schema points to so it can tell what is wrong with an invalid value, and reports a `ValidationError` instead of a `MissingRefError` when such a ref cannot be loaded.
