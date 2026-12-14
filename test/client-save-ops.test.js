import assert from 'node:assert/strict';
import test from 'node:test';

import { buildSaveOps } from '../client/save-ops.js';

test('a draft key becomes one nested settings path, never a bare key', () => {
  // The regression this guards: a draft key that is not a config path used to be
  // sent verbatim, and the Host refuses the whole batch for a path the schema
  // does not know. Every write must therefore be a real nested path.
  const ops = buildSaveOps({ 'connection.binDir': '/opt/lark', 'card.showTools': false });
  assert.deepEqual(ops.map((op) => op.path.join('.')), ['connection.binDir', 'card.showTools']);
  assert.equal(ops.some((op) => op.path.length === 1), false, 'no bare top-level path');
});

test('nested configuration paths are split from their dotted draft key', () => {
  const ops = buildSaveOps({ 'card.showTools': false, 'session.maxSessions': 5 });
  assert.deepEqual(ops, [
    { op: 'set', path: ['card', 'showTools'], value: false },
    { op: 'set', path: ['session', 'maxSessions'], value: 5 },
  ]);
});

test('an empty draft produces no writes', () => {
  assert.deepEqual(buildSaveOps({}), []);
  assert.deepEqual(buildSaveOps(undefined), []);
});

test('undefined values are skipped, since they are not JSON', () => {
  const ops = buildSaveOps({ 'session.model': '', 'session.provider': undefined });
  assert.deepEqual(ops, [{ op: 'set', path: ['session', 'model'], value: '' }]);
});

test('an empty dotted segment is dropped instead of producing an invalid path', () => {
  const ops = buildSaveOps({ 'session..model': 'primary', '': 'ignored' });
  assert.deepEqual(ops, [{ op: 'set', path: ['session', 'model'], value: 'primary' }]);
});

test('page-only keys never reach the Host as configuration', () => {
  // The page keeps no local-only keys now that it holds no credential, but the
  // filter is what keeps a future one from being written as a config path.
  const ops = buildSaveOps({ secret: 'should-not-be-written', 'card.showTools': true });
  assert.deepEqual(ops.map((op) => op.path.join('.')), ['card.showTools']);
});
