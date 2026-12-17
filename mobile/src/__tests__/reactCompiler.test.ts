/**
 * Every component and hook in src/ must get through React Compiler.
 *
 * The app relies on the compiler for memoization (Phase 5 of the refactor removed the
 * hand-written useMemo/useCallback). But builds run it with panicThreshold 'NONE', so a function
 * it can't handle (e.g. `try … finally`) is left uncompiled without a word: its callbacks get a
 * new identity every render and the effects that depend on them re-run every render. Neither
 * lint nor `react-compiler-healthcheck` notices, so this test does.
 *
 * It reads the files itself instead of relying on jest's transform, which only covers files
 * some test imports.
 */
import type * as Babel from '@babel/core';

// Node's file access in Jest (the app's TypeScript setup has no Node types).
declare const __dirname: string;
type DirEntry = { name: string; isDirectory: () => boolean };
type RequireFn = { (id: string): unknown; resolve: (id: string, options: { paths: string[] }) => string };
const nodeRequire = require as unknown as RequireFn;
const fs = nodeRequire('fs') as {
    readFileSync: (file: string, encoding: 'utf8') => string;
    readdirSync: (dir: string, options: { withFileTypes: true }) => DirEntry[];
};
const path = nodeRequire('path') as {
    join: (...parts: string[]) => string;
    resolve: (...parts: string[]) => string;
    dirname: (file: string) => string;
    relative: (from: string, to: string) => string;
};

const MOBILE = path.resolve(__dirname, '../..');
const SRC = path.join(MOBILE, 'src');

/**
 * `file:line function` entries allowed to stay uncompiled, e.g. 'features/game/Foo.tsx:12 Foo'.
 * An entry needs a comment saying why the code can't be changed to compile and why skipping
 * memoization there is harmless. Prefer `'use no memo'` in the function itself, which this test
 * already accepts.
 */
const ALLOWED: string[] = [];

// Resolve Babel, the compiler and the TS preset from babel-preset-expo's folder, as the preset
// itself requires the compiler, so the test runs the version the app is built with.
const fromMobile = (name: string) => nodeRequire.resolve(name, { paths: [MOBILE] });
const PRESET_DIR = path.dirname(fromMobile('babel-preset-expo/package.json'));
const fromPreset = (name: string) => nodeRequire(nodeRequire.resolve(name, { paths: [PRESET_DIR] }));
const babel = fromPreset('@babel/core') as typeof Babel;
const reactCompiler = fromPreset('babel-plugin-react-compiler') as Babel.PluginItem;
const presetTypescript = fromPreset('@babel/preset-typescript') as Babel.PluginItem;

/**
 * The compiler options of a production Android build: babel.config.js loaded with Metro's
 * caller, then babel-preset-expo's own entry picked out (target, environment, opt-out
 * directives, panicThreshold). compilationMode is left at the plugin default, as the preset does.
 */
function buildCompilerOptions(): Record<string, unknown> {
    const loaded = babel.loadOptions({
        cwd: MOBILE,
        filename: path.join(SRC, 'app/_layout.tsx'),
        caller: { name: 'metro', bundler: 'metro', platform: 'android', isDev: false, supportsReactCompiler: true } as Babel.TransformCaller,
    }) as { plugins: { key: string; options: Record<string, unknown> }[] } | null;
    const plugin = loaded?.plugins.find(entry => entry.key === 'react-forget');
    if (!plugin) throw new Error('babel-preset-expo no longer adds React Compiler with these caller options');
    return plugin.options;
}

/** Non-test source files: no __tests__, *.test.*, type declarations or src/test helpers. */
function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return entry.name === '__tests__' || full === path.join(SRC, 'test') ? [] : sourceFiles(full);
        }
        return /\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name) ? [full] : [];
    });
}

type Loc = { start: { line: number; column: number } } | null | undefined;
type CompilerEvent = {
    kind: string;
    fnLoc?: Loc;
    data?: string;
    detail?: { reason?: string; description?: string | null; options?: { reason?: string }; loc?: Loc; primaryLocation?: () => Loc };
};

type FunctionInfo = { name: string; optedOut: boolean };
const position = (loc: { line: number; column: number }) => `${loc.line}:${loc.column}`;

/**
 * Notes, by start position, each function's name (for the messages) and whether it opts out
 * with a directive such as 'use no memo'. A function that opts out and doesn't compile still
 * gets its CompileError logged, with no other event to tell them apart, so this is how the
 * test lets it pass.
 */
function functionInfoPlugin(functions: Map<string, FunctionInfo>, optOutDirectives: string[], file: { optedOut: boolean }): Babel.PluginObj {
    const optsOut = (directives: Babel.types.Directive[]) => directives.some(directive => optOutDirectives.includes(directive.value.value));
    return {
        visitor: {
            Program(program) {
                file.optedOut = optsOut(program.node.directives);
                program.traverse({
                    Function(fn) {
                        const { loc, body } = fn.node;
                        if (!loc) return;
                        const own = 'id' in fn.node && fn.node.id ? fn.node.id.name : null;
                        const holder = fn.findParent(parent => parent.isVariableDeclarator() || parent.isExportDefaultDeclaration());
                        const held = holder?.isVariableDeclarator() && holder.node.id.type === 'Identifier' ? holder.node.id.name : 'default export';
                        functions.set(position(loc.start), {
                            name: own ?? (holder ? held : '<anonymous>'),
                            optedOut: body.type === 'BlockStatement' && optsOut(body.directives),
                        });
                    },
                });
            },
        },
    };
}

/** One message per function the compiler gave up on in `file`. */
function compileFile(file: string, compilerOptions: Record<string, unknown>): string[] {
    const events: CompilerEvent[] = [];
    const functions = new Map<string, FunctionInfo>();
    const fileState = { optedOut: false };
    babel.transformSync(fs.readFileSync(file, 'utf8'), {
        filename: file,
        babelrc: false,
        configFile: false,
        code: false,
        // Plugins run before presets, so the compiler sees the TypeScript source, as in the app.
        presets: [presetTypescript],
        plugins: [
            functionInfoPlugin(functions, compilerOptions.customOptOutDirectives as string[], fileState),
            [reactCompiler, { ...compilerOptions, logger: { logEvent: (_file: string, event: CompilerEvent) => events.push(event) } }],
        ],
    });
    if (fileState.optedOut) return [];
    const relative = path.relative(SRC, file).replace(/\\/g, '/');

    // CompileError: the compiler bailed out of a function, which then ships as written.
    // PipelineError: the compiler itself crashed on it; same result.
    // CompileDiagnostic is not counted: it's only logged by the optional JSX-inlining pass (off
    // here) for a JSX element it didn't inline, and the function still compiles.
    return events
        .filter(event => event.kind === 'CompileError' || event.kind === 'PipelineError')
        .flatMap(event => {
            const start = event.fnLoc?.start ?? event.detail?.loc?.start ?? event.detail?.primaryLocation?.()?.start;
            const fn = start ? functions.get(position(start)) : undefined;
            if (fn?.optedOut) return [];
            const reason = event.detail?.reason ?? event.detail?.options?.reason ?? event.data?.split('\n')[0] ?? 'unknown reason';
            const description = event.detail?.description ? ` (${event.detail.description})` : '';
            return [`${relative}:${start?.line ?? '?'} ${fn?.name ?? '<unknown>'} — ${reason}${description}`];
        })
        .filter(message => !ALLOWED.some(entry => message.startsWith(`${entry} `)));
}

describe('React Compiler', () => {
    it('compiles every component and hook in src/', () => {
        const compilerOptions = buildCompilerOptions();
        const files = sourceFiles(SRC);
        expect(files.length).toBeGreaterThan(100);
        const failures = files.flatMap(file => compileFile(file, compilerOptions));
        // Fails with one line per function: `file:line function — reason`.
        expect(failures).toEqual([]);
    }, 60_000);
});
