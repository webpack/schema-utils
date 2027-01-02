/* global jest */

import Module from "module";
import path from "path";

// Jest keeps modules in a registry of its own instead of in `require.cache`
const isJest = typeof jest !== "undefined";

/**
 * Runs a function that loads fresh copies of the sources, without replacing the already loaded ones.
 * @param {() => void} fn function
 * @returns {void}
 */
export function isolateModules(fn) {
  if (isJest) {
    jest.isolateModules(fn);

    return;
  }

  const src = path.resolve(__dirname, "../../src");

  const removeSources = () => {
    const removed = Object.keys(require.cache)
      .filter((id) => id.startsWith(src))
      .map((id) => [id, require.cache[id]]);

    for (const [id] of removed) {
      delete require.cache[id];
    }

    return removed;
  };
  const loaded = removeSources();

  try {
    fn();
  } finally {
    removeSources();

    for (const [id, module] of loaded) {
      require.cache[id] = module;
    }
  }
}

/**
 * Replaces webpack for the code that loads it while the function runs.
 * @param {object} webpack what `require("webpack")` returns
 * @param {() => Promise<void>} fn function
 * @returns {Promise<void>}
 */
export async function withWebpack(webpack, fn) {
  if (isJest) {
    jest.doMock("webpack", () => webpack);

    try {
      await fn();
    } finally {
      jest.dontMock("webpack");
      // A mock once required stays in the registry for the next `doMock`
      jest.resetModules();
    }

    return;
  }

  const id = require.resolve("webpack");
  const loaded = require.cache[id];

  require.cache[id] = Object.assign(new Module(id), {
    exports: webpack,
    loaded: true,
  });

  try {
    await fn();
  } finally {
    if (loaded) {
      require.cache[id] = loaded;
    } else {
      delete require.cache[id];
    }
  }
}
