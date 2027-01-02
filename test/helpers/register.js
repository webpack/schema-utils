const { snapshot } = require("node:test");

// Transpiles the sources and the tests, which are ECMAScript modules with extensionless requests
require("@babel/register").default({
  // `cache` would be shared with the other versions of Node.js
  cache: false,
});

// The snapshots are messages, keep them readable instead of escaping them as JSON
snapshot.setDefaultSnapshotSerializers([String]);
