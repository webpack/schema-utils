// Jest runs the tests on the versions of Node.js without a usable `node:test` (see `test:legacy` in
// package.json), newer ones use `node --test`. Jest is not a dev dependency, CI installs it where it
// is needed (see .github/workflows/nodejs.yml).

/** @type {import("jest").Config} */
module.exports = {
  testEnvironment: "node",
  testTimeout: 60000,
  collectCoverageFrom: ["<rootDir>/src/**/*.js"],
  moduleNameMapper: {
    "^node:test$": "<rootDir>/test/helpers/jest-node-test.js",
  },
};
