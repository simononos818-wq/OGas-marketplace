import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLpgRequest } from '../lib/ogas-intent.mjs';
test('bulk tonnes and retail kg are distinct', () => {
  assert.deepEqual(parseLpgRequest('I need 2 tonnes delivered to my plant'), { intent: 'bulk', quantityKg: 2000 });
  assert.deepEqual(parseLpgRequest('I need 12.5kg gas'), { intent: 'retail', quantityKg: 12.5 });
  assert.deepEqual(parseLpgRequest('I need two tons of LPG'), { intent: 'bulk', quantityKg: 2000 });
  assert.deepEqual(parseLpgRequest('I need gas'), { intent: 'retail', quantityKg: null });
  assert.deepEqual(parseLpgRequest('I smell gas'), { intent: 'safety', quantityKg: null });
});
