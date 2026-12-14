import test from 'node:test';
import assert from 'node:assert/strict';
import { hasProviderKeyShape } from './lib/provider-key-scan.mjs';

const fixture = 'sk-' + 'X'.repeat(20);
test('generated mask utility names are not keys', () => {
  for (const shape of ['linear', 'radial', 'conic']) {
    for (const side of ['from', 'to']) {
      const name = `mask-image-${shape}-${side}-color`;
      assert.equal(hasProviderKeyShape(`mask-image-${shape}-${side}-pos`), false);
      assert.equal(hasProviderKeyShape(`{"${name}":[1]}`), false);
      assert.equal(hasProviderKeyShape(`${name} ${fixture}`), true);
      assert.equal(hasProviderKeyShape(`${name}-suffix`), true);
    }
  }
});
test('preserve detection in embedded and prefixed literals', () => {
  for (const prefix of ['', 'Bearer ', 'ma', 'value=', '_']) {
    assert.equal(hasProviderKeyShape(prefix + fixture), true);
  }
});
