---
"schema-utils": patch
---

Treat webpack's `cli`, `tsType` and `added` schema keys as annotations for `undefinedAsNull`, so an `enum` that also carries them still turns `undefined` into `null`.
