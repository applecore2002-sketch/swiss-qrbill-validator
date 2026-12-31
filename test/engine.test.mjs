import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSwissIban, validateSwissQrr, validateScorRef, evaluateSwissQrBatch } from '../src/engine.js';
test('Swiss QR-IBAN Mod-97 & 27-digit QRR Mod-10 recursive', () => {
  const ib = validateSwissIban('CH4431999123000889012');
  assert.equal(ib.valid, true);
  assert.equal(ib.isQrIban, true);
  assert.equal(validateSwissQrr('210000000003139471430009017').valid, true);
  assert.equal(validateSwissQrr('210000000003139471430009049').valid, false);
  assert.equal(validateScorRef('RF18539007547034').valid, true);
});
