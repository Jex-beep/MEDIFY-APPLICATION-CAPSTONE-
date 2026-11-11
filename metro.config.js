// https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// tslib 1.x (a dependency of pdf-lib) exposes an "import" entry that reads a
// default export the bundler cannot provide ("Cannot destructure property
// '__extends' of 'tslib.default'"). Point bare `tslib` imports at its plain
// ES module build instead; it is resolved from the importing package, so each
// package keeps its own tslib version.
const resolveDefault = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = resolveDefault ?? context.resolveRequest;
  if (moduleName === 'tslib') {
    return resolve(context, 'tslib/tslib.es6.js', platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
