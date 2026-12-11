// Expo's default Metro config (monorepo aware). The only addition is a QA-only polyfill, enabled by
// EXPO_PUBLIC_QA_HOOK=1 at bundle time; store builds never set it.
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
if (process.env.EXPO_PUBLIC_QA_HOOK === "1") {
  const prev = config.serializer.getPolyfills;
  config.serializer.getPolyfills = (opts) => [
    ...(prev ? prev(opts) : []),
    require.resolve("./qa/hook-polyfill.js"),
  ];
}
module.exports = config;
