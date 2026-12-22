import { readFileSync } from 'node:fs';

/**
 * Reads a JSON file from the data/ folder at the package root. The relative
 * path is the same from src/data and dist/data.
 */
export function readDataFile(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../../data/${name}`, import.meta.url), 'utf8'));
}
