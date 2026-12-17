// https://docs.expo.dev/guides/using-eslint/
const fs = require('fs');
const path = require('path');
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Read from disk so a new feature folder is covered without touching this file.
const SRC = path.join(__dirname, 'src');
const FEATURES = fs
  .readdirSync(path.join(SRC, 'features'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const TOP_LEVEL = fs.readdirSync(SRC).filter((name) => name !== 'features');
// Glob `except` patterns are matched against absolute paths as given, so build them
// with forward slashes (a backslash would escape the `*`).
const FEATURES_GLOB = `${SRC.replace(/\\/g, '/')}/features`;

// Tests import the internals they test, so the boundary rules skip them.
const TESTS = ['**/__tests__/**'];

const UI_MESSAGE = 'components/ui stays generic: pass data and callbacks in as props.';

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    // The eslint-config-expo resolver already maps `@/…` (tsconfig paths) and
    // `@dutch-pub/shared` (node_modules), so the import rules below see real files.
    files: ['src/**/*.{ts,tsx}'],
    ignores: TESTS,
    settings: {
      // Don't parse packages for their exports: a package can't import back into
      // src, so it can't close a cycle, and tsc already checks what we import from
      // it. Saves about 6 s of the ~12 s that no-cycle adds to a cold lint.
      'import/ignore': ['node_modules'],
    },
    rules: {
      // A cycle through a feature's barrel can read an import before its module
      // has finished loading (Phase 2 hit this). Type-only imports are erased at
      // build time, and the rule skips them by default.
      'import/no-cycle': 'error',
      // Only a feature's index.ts is its public API. Checked on the resolved file,
      // so a relative path into another feature (`../../rooms/…`) is caught too.
      // Glob zones, so each file matches only one: directory-form exceptions cost a
      // failed module lookup per zone and file, about 5 s per lint.
      'import/no-restricted-paths': [
        'error',
        {
          basePath: SRC,
          zones: [
            {
              target: TOP_LEVEL.map((name) => `./${name}`),
              from: './features/**',
              except: [`${FEATURES_GLOB}/*/index.ts`],
              message: "Import a feature through its index: '@/features/<name>'.",
            },
            ...FEATURES.map((feature) => ({
              target: `./features/${feature}`,
              from: './features/**',
              except: [`${FEATURES_GLOB}/${feature}/**`, `${FEATURES_GLOB}/*/index.ts`],
              message: "Import another feature through its index: '@/features/<name>'.",
            })),
          ],
        },
      ],
    },
  },
  // Inside a feature, its own files are imported relatively: its own barrel would
  // cycle back at load time, and `@/features/<own>/…` hides that the file is local.
  ...FEATURES.map((feature) => ({
    files: [`src/features/${feature}/**/*.{ts,tsx}`],
    ignores: TESTS,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: `^@/features/${feature}(/|$)`,
              message: `Inside the ${feature} feature, import its files with a relative path.`,
            },
          ],
        },
      ],
    },
  })),
  {
    // The generic UI kit stays free of app state, so any screen or feature can use
    // it. Tests included. No feature block matches these files, so neither block's
    // `no-restricted-imports` replaces the other's.
    files: ['src/components/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '^@/(store|providers|features|components/shell)(/|$)', message: UI_MESSAGE },
            { regex: '^(\\.\\./)+(store|providers|features|shell)(/|$)', message: UI_MESSAGE },
          ],
        },
      ],
    },
  },
  {
    // One way to import a module: by name. The default export only duplicated the
    // named one, so a module could be imported under two names. Expo Router needs
    // each route's default export, so src/app keeps it. A rule key no other block
    // sets, so it adds to the blocks above instead of replacing one of them.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/app/**'],
    rules: {
      'import/no-default-export': 'error',
    },
  },
]);
