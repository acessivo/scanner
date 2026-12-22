import { readFileSync } from 'node:fs';

interface PackageJson {
  version: string;
}

/**
 * The version of this package, read from package.json so it is never out
 * of step with the release. The path is the same from src/ and dist/.
 */
export const version: string = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as PackageJson
).version;
