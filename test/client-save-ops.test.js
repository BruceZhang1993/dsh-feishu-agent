import assert from 'node:assert/strict';
import test from 'node:test';

import { buildSaveOps } from '../client/save-ops.js';

test('a typed secret becomes an app-secret write, never a bare "secret" path', () => {
  // This is the regression that made saving credentials fail: the draft key
  // `secret` was sent as the config path `secret`, which the Host refuses.
  const ops = buildSaveOps({ secret: 'app-secret-value', 'connection.appId': 'cli_x' }, 'app-secret-value');
  assert.deepEqual(
    ops.map((op) => op.path.join('.')),
    ['connection.appId', 'connection.appSecret'],
  );
  assert.equal(ops.some((op) => op.path.join('.') === 'secret'), false);
  assert.equal(ops.at(-1).value, 'app-secret-value');
});

test('the clear-secret toggle writes an empty secret and is not its own path', () => {
  const ops = buildSaveOps({ clearSecret: true }, '');
  assert.deepEqual(ops, [{ op: 'set', path: ['connection', 'appSecret'], value: '' }]);
});

test('nested configuration paths are split from their dotted draft key', () => {
  const ops = buildSaveOps({ 'card.showTools': false, 'session.maxSessions': 5 });
  assert.deepEqual(ops, [
    { op: 'set', path: ['card', 'showTools'], value: false },
    { op: 'set', path: ['session', 'maxSessions'], value: 5 },
  ]);
});

test('an empty draft with no secret produces no writes', () => {
  assert.deepEqual(buildSaveOps({}, ''), []);
  assert.deepEqual(buildSaveOps(undefined, ''), []);
});

test('undefined values are skipped, since they are not JSON', () => {
  const ops = buildSaveOps({ 'session.model': '', 'session.provider': undefined });
  assert.deepEqual(ops, [{ op: 'set', path: ['session', 'model'], value: '' }]);
});

test('a typed secret wins over the clear toggle only when both are set to write', () => {
  // The page cannot reach this state, but the builder must still be total.
  const ops = buildSaveOps({ clearSecret: true }, 'typed');
  assert.deepEqual(
    ops.map((op) => op.value),
    ['typed', ''],
  );
});
