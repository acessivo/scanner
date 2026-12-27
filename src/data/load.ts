/**
 * Data files given by the caller, by file name (for example "wcag.json").
 * Used where there is no file system, such as in a browser extension.
 */
const provided = new Map<string, unknown>();

/**
 * Gives the contents of data files to use instead of reading them from the
 * package's data/ folder. Needed in browsers, where there is no file system:
 * import the JSON files from "@acessivo/scanner/data/..." with the bundler
 * and pass them here before using the rest of "@acessivo/scanner/core".
 */
export function provideData(files: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(files)) provided.set(name, value);
}

interface NodeFs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}

/**
 * The Node.js file system module, found at run time so this module has no
 * import a browser bundler would have to resolve.
 */
function nodeFs(): NodeFs | undefined {
  const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown } }).process;
  return proc?.getBuiltinModule?.('node:fs') as NodeFs | undefined;
}

/**
 * Reads a JSON file from the data/ folder at the package root, unless its
 * contents were given with provideData(). The relative path is the same from
 * src/data and dist/data.
 */
export function readDataFile(name: string): unknown {
  if (provided.has(name)) return provided.get(name);
  const fs = nodeFs();
  if (!fs) {
    throw new Error(
      `Data file ${name} is not available: call provideData() with the contents of @acessivo/scanner/data/${name} first.`,
    );
  }
  return JSON.parse(fs.readFileSync(new URL(`../../data/${name}`, import.meta.url), 'utf8'));
}
