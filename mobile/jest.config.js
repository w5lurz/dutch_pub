const expoPreset = require('jest-expo/jest-preset');

// babel-preset-expo runs React Compiler only when the caller says it supports it, which Metro
// does and jest-expo doesn't. Turn it on here so tests run the same memoized code as the app:
// hooks without hand-written useCallback/useMemo would otherwise re-run effects only in tests.
const JS_TRANSFORM = '\\.[jt]sx?$';
const [babelJest, babelOptions] = expoPreset.transform[JS_TRANSFORM];
const transform = {
    ...expoPreset.transform,
    [JS_TRANSFORM]: [babelJest, { ...babelOptions, caller: { ...babelOptions.caller, supportsReactCompiler: true } }],
};

/** @type {import('jest').Config} */
module.exports = {
    preset: 'jest-expo',
    // Picks the JS (not native) builds of Reanimated / Worklets in tests.
    resolver: 'react-native-reanimated/jest/resolver',
    setupFiles: ['./jest.setup.js'],
    transform,
    testPathIgnorePatterns: ['/node_modules/', '/\\.expo/'],
    // The "react-native" exports of immer and react-redux are ES modules Jest cannot require;
    // use their CommonJS builds.
    moduleNameMapper: {
        // tsconfig's `@/assets/*` (mobile/assets): jest-expo maps only `@/*` (to src/) from tsconfig.
        '^@/assets/(.*)$': '<rootDir>/assets/$1',
        '^immer$': '<rootDir>/node_modules/immer/dist/cjs/index.js',
        '^react-redux$': '<rootDir>/node_modules/react-redux/dist/cjs/index.js',
    },
    // @dutch-pub/shared resolves to ../packages/shared (outside node_modules). Its dist is
    // already compiled CommonJS: transforming it again would add Babel runtime imports that
    // cannot be resolved from there.
    transformIgnorePatterns: [...expoPreset.transformIgnorePatterns, '/packages/shared/dist/'],
};
