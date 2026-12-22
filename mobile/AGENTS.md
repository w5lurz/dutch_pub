This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Project layout (`src/`)

Lint enforces the import rules below (feature boundaries, `components/ui`, cycles, default exports).

- **`app/`: routes only.** A route renders a screen from `features/` and sets route options. Keep it under ~80 lines.
- **`features/<name>/`: one folder per domain** (game, rooms, play, friends, chat, auth, account, leaderboard, looks, welcome, dev).
  - Inside a feature: components (in sub-folders where the feature is big), custom hooks in `hooks/`, pure functions in `logic/` (not in hook files), tests in `__tests__/`.
  - A context provider keeps its `useX` beside it.
  - A file used by only one feature lives in that feature.
- **`components/`: only code used by two or more features.**
  - `ui/` is generic: it never imports `@/store`, `@/providers`, `@/features` or `components/shell`. Pass data and callbacks in as props.
  - `shell/` holds the app frame (toast, banners); `cards/` and `icons/` hold the art.
- **Other folders:**
  - `providers/`: app-wide providers (socket, game sync, the provider tree in `AppProviders`).
  - `store/`: Redux slices.
  - `lib/`: cross-cutting helpers only (api, storage, setting stores, theme, toast, haptics, sounds…).
  - `bootstrap.ts`: app start-up.
- **Imports between features:** another feature or a route imports a feature only through its `index.ts` (`@/features/rooms`). That barrel exports only what's used outside.
- **Imports inside a feature:** relative paths, and no barrels inside a feature.
- **Tests** may import a feature's internals directly.
- **Exports:** named exports only. Route files are the one exception: Expo Router needs their `export default`.
- **No import cycles.** Type-only imports don't count. A cycle through a barrel can crash at load time.

## React Compiler

- It is on (`app.json` → `experiments.reactCompiler`), and the code relies on it for memoization. Don't add `useMemo`, `useCallback` or `memo` by default.
- Add them only where they are still needed, each with a comment saying why:
  - Reanimated and gesture code.
  - A component drawn per item inside a `.map()` list (the compiler can't skip single items).
  - A function an effect depends on, where `exhaustive-deps` can't see that it's stable.
- **A component or hook the compiler can't handle ships uncompiled, silently.** `src/__tests__/reactCompiler.test.ts` fails when that happens.
  - Usual causes: `try … finally`, a `throw` inside `try`, `??` or `?:` inside `try`.
  - The fix: move that part into a module-level function, or put the `finally` line after the `try/catch`.
- **Hooks are recognised only by `useX` names.** Export a setting store's hook as `useX` and call that. Never call `store.use()` in a component: it would be cached.
- Jest runs the compiler too (`jest.config.js`), so tests run the same code as the app.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- UI text goes through i18next: `t('section.key')` (`useTranslation()` in components, `i18n.t` from `@/i18n` elsewhere), never a literal string. Add the key to `src/i18n/locales/en.ts` and to every other language there (`tsc` and `src/i18n/__tests__/locales.test.ts` fail on a missing key or placeholder). Messages from the server stay English on the wire: show them through `serverMessage()` and add new ones to `src/i18n/serverMessages.ts`.

- NativeWind: never add `shadow-*`, `ring-*`, `transition-*` / `animate-*` classes conditionally (e.g. only when `selected`). They are built from CSS variables / animations, so adding them after a component's first render makes NativeWind "upgrade" (remount) it. In dev that logs a warning which serializes the props and crashes with "Couldn't find a LinkingContext context". Keep such classes static, or toggle colour/border classes instead. Likewise, only use `active:`/`focus:` classes on `Pressable`/`TextInput`, never added later to a `View`.
- NativeWind: never pass a **function** `style` to `Pressable` (`style={({ pressed }) => ...}`). NativeWind's Pressable wrapper drops it, so any size/layout in it is lost. Use `active:` classes, or track pressed state with `onPressIn`/`onPressOut` and pass a plain style.
- Colours / dark mode: the Tailwind palette (white, black, gray, red, green, blue, yellow, orange) is CSS variables from `src/global.css` that flip with the app's colour scheme (each scale reversed, white -> gray-900), so normal classes like `bg-white text-gray-900` work in both modes. Don't use `dark:` variants or other Tailwind palettes. Where a colour value is needed instead of a className (navigation, spinners, SVG icons, animated styles), use `useTheme()` from `@/lib/theme`, never a hard-coded hex. The colour scheme is the Account tab's Appearance (System / Light / Dark, `src/lib/appearance.ts`): read it with `useAppColorScheme()` / `useTheme()`, never React Native's `useColorScheme` (on the web it only knows the system setting). Playing card faces use the fixed `card-*` colours and stay light.
- Gesture Handler v3 hook configs (`usePanGesture({...})` etc.): no object spread inside the config object; the worklets Babel plugin rejects it.

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
