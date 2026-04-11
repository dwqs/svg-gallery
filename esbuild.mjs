import * as esbuild from 'esbuild';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const isWatch = process.argv.includes('--watch');

/**
 * css-tree and csso use createRequire(import.meta.url) to load JSON files,
 * which breaks when esbuild bundles to CJS. This plugin rewrites those
 * files to use static imports instead.
 */
const patchCreateRequirePlugin = {
  name: 'patch-createRequire',
  setup(build) {
    // data-patch.js → inline the JSON directly
    build.onLoad(
      { filter: /css-tree[\\/]lib[\\/]data-patch\.js$/ },
      (args) => {
        const jsonPath = resolve(dirname(args.path), '..', 'data', 'patch.json');
        const json = readFileSync(jsonPath, 'utf-8');
        return { contents: `export default ${json};`, loader: 'js' };
      }
    );

    // data.js → replace createRequire with static imports
    build.onLoad(
      { filter: /css-tree[\\/]lib[\\/]data\.js$/ },
      (args) => {
        const src = readFileSync(args.path, 'utf-8');
        const rewritten = src
          .replace(/import\s*{\s*createRequire\s*}\s*from\s*'module';\s*/, '')
          .replace(/const\s+require\s*=\s*createRequire\(import\.meta\.url\);\s*/, '')
          .replace(
            /const\s+mdnAtrules\s*=\s*require\(['"]mdn-data\/css\/at-rules\.json['"]\);/,
            `import mdnAtrules from 'mdn-data/css/at-rules.json';`
          )
          .replace(
            /const\s+mdnProperties\s*=\s*require\(['"]mdn-data\/css\/properties\.json['"]\);/,
            `import mdnProperties from 'mdn-data/css/properties.json';`
          )
          .replace(
            /const\s+mdnSyntaxes\s*=\s*require\(['"]mdn-data\/css\/syntaxes\.json['"]\);/,
            `import mdnSyntaxes from 'mdn-data/css/syntaxes.json';`
          );
        return { contents: rewritten, loader: 'js' };
      }
    );

    // version.js (css-tree + csso) → inline version from package.json
    build.onLoad(
      { filter: /(?:css-tree|csso)[\\/]lib[\\/]version\.js$/ },
      (args) => {
        const pkgPath = resolve(dirname(args.path), '..', 'package.json');
        const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8'));
        return {
          contents: `export const version = ${JSON.stringify(pkg.version)};`,
          loader: 'js',
        };
      }
    );
  },
};

/** @type {esbuild.BuildOptions} */
const buildOptions = {
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'out/extension.js',
  external: ['vscode'],
  format: 'cjs',
  platform: 'node',
  sourcemap: true,
  loader: { '.json': 'json' },
  plugins: [patchCreateRequirePlugin],
};

if (isWatch) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('Watching for changes...');
} else {
  await esbuild.build(buildOptions);
  console.log('Build complete');
}
