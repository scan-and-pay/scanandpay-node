import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SDK_VERSION } from '../src/constants';

const __dirname = dirname(fileURLToPath(import.meta.url));

describe('README — API versioning sample', () => {
  it('the SDK_VERSION comment matches the SDK_VERSION constant', () => {
    const readme = readFileSync(join(__dirname, '..', 'README.md'), 'utf8');
    const match = readme.match(/console\.log\(SDK_VERSION\);\s*\/\/\s*([\d.]+)/);
    expect(match).not.toBeNull();
    expect(match?.[1]).toBe(SDK_VERSION);
  });
});
