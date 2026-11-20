import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SCOPE_REQUIREMENTS,
  applyErrorOutcome,
  consoleBaseUrl,
  evaluateScopes,
  feishuErrorDetails,
  maskAppId,
  normalizeScopes,
  requirementsFor,
  scopeConsoleUrl,
} from '../lib/permissions.js';

/** The grant list a healthy tenant returns, keyed by what the bridge uses. */
function grantedList() {
  return [
    { scope_name: 'im:message:send_as_bot', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'im:message.p2p_msg:readonly', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'im:message.group_at_msg:readonly', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'im:chat:read', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'cardkit:card:write', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'im:resource', grant_status: 1, scope_type: 'tenant' },
    // Reading a quoted message: the direct-message read scope plus, for a
    // group, `im:message.group_msg` — Feishu requires both for an app identity.
    { scope_name: 'im:message:readonly', grant_status: 1, scope_type: 'tenant' },
    { scope_name: 'im:message.group_msg', grant_status: 1, scope_type: 'tenant' },
  ];
}

test('every requirement declares a key, alternatives, and bilingual copy', () => {
  const keys = new Set();
  for (const requirement of SCOPE_REQUIREMENTS) {
    assert.equal(typeof requirement.key, 'string');
    assert.ok(requirement.key.length > 0);
    assert.ok(!keys.has(requirement.key), `duplicate requirement key ${requirement.key}`);
    keys.add(requirement.key);
    assert.ok(Array.isArray(requirement.anyOf) && requirement.anyOf.length > 0);
    assert.ok(requirement.anyOf.every((scope) => typeof scope === 'string' && scope.length > 0));
    assert.equal(typeof requirement.label.zh, 'string');
    assert.equal(typeof requirement.label.en, 'string');
    assert.equal(typeof requirement.purpose.zh, 'string');
    assert.equal(typeof requirement.purpose.en, 'string');
  }
});

test('the effective requirement list follows the live feature flags', () => {
  const defaults = requirementsFor({});
  // The five always-on capabilities plus the optional reaction marks, the
  // optional attachment download and the two optional quoted-message reads.
  assert.deepEqual(
    defaults.map((entry) => entry.key),
    [
      'message.send',
      'message.receive.p2p',
      'message.receive.groupAt',
      'chat.read',
      'card.write',
      'message.reaction',
      'resource.download',
      'message.quoted.private',
      'message.quoted.group',
    ],
  );
  // Reaction marks are decoration: a tenant that lacks the scope keeps working,
  // so the requirement must never block a complete check.
  assert.equal(defaults.find((entry) => entry.key === 'message.reaction').required, false);
  const noReactions = requirementsFor({ reactions: false });
  assert.equal(noReactions.some((entry) => entry.key === 'message.reaction'), false);
  assert.equal(defaults.find((entry) => entry.key === 'resource.download').required, false);
  // One feature flag gates two requirements; neither may be promoted to
  // "required", or a tenant without the level-2 group scope could never reach
  // a complete check.
  for (const entry of defaults.filter((item) => item.needed && item.feature === 'quotedContext')) {
    assert.equal(entry.required, false, `${entry.key} must stay optional`);
  }
  const noQuoted = requirementsFor({ quotedContext: false });
  assert.equal(noQuoted.some((entry) => entry.key.startsWith('message.quoted.')), false);
  // Receiving every group message only matters when @-mentions are not required.
  assert.equal(defaults.some((entry) => entry.key === 'message.receive.groupAll'), false);
  const all = requirementsFor({ requireMentionInGroup: false });
  const groupAll = all.find((entry) => entry.key === 'message.receive.groupAll');
  assert.ok(groupAll);
  assert.equal(groupAll.required, true);
  const noAttachments = requirementsFor({ attachmentsEnabled: false });
  assert.equal(noAttachments.some((entry) => entry.key === 'resource.download'), false);
});

test('a healthy tenant is reported complete even when it granted another alternative', () => {
  const check = evaluateScopes(grantedList(), requirementsFor({}), { now: 42 });
  assert.equal(check.complete, true);
  assert.equal(check.checkedAt, 42);
  assert.deepEqual(check.missingRequired, []);
  assert.deepEqual(check.pendingScopes, []);
  // The reaction scope is optional and the grant list above does not carry it,
  // so it is reported as undeclared — but it can never make the check fail.
  assert.deepEqual(check.undeclaredScopes, ['im:message', 'im:message.reactions:write_only']);
  assert.equal(check.canApply, false);
  assert.equal(check.grantedRequired, 5);
  assert.equal(check.totalRequired, 5);
  // Optional capabilities are reported separately; they never change the count.
  assert.equal(check.missingOptional.length > 0, true);
  // im:chat:readonly is absent, but im:chat:read is granted; the any-of set is
  // the whole point of this module.
  const chat = check.requirements.find((entry) => entry.key === 'chat.read');
  assert.equal(chat.satisfied, true);
  assert.equal(chat.grantedScope, 'im:chat:read');
  assert.deepEqual(chat.undeclaredAlternatives, ['im:chat:readonly', 'im:chat']);
});

test('a declared but ungranted scope makes the check incomplete and requestable', () => {
  const listed = grantedList().map((scope) =>
    scope.scope_name === 'cardkit:card:write' ? { ...scope, grant_status: 2 } : scope,
  );
  const check = evaluateScopes(listed, requirementsFor({}));
  assert.equal(check.complete, false);
  assert.deepEqual(check.missingRequired, ['card.write']);
  assert.deepEqual(check.pendingScopes, ['cardkit:card:write']);
  assert.equal(check.canApply, true);
  const card = check.requirements.find((entry) => entry.key === 'card.write');
  assert.equal(card.satisfied, false);
  assert.deepEqual(card.pendingAlternatives, ['cardkit:card:write']);
});

test('a scope the app never enabled is reported undeclared, not requestable', () => {
  const listed = grantedList().filter((scope) => scope.scope_name !== 'cardkit:card:write');
  const check = evaluateScopes(listed, requirementsFor({}));
  assert.equal(check.complete, false);
  assert.deepEqual(check.missingRequired, ['card.write']);
  assert.deepEqual(check.undeclaredScopes, ['cardkit:card:write', 'im:message', 'im:message.reactions:write_only']);
  assert.deepEqual(check.pendingScopes, []);
  assert.equal(check.canApply, false);
});

test('a missing optional capability does not fail the check', () => {
  const listed = grantedList().filter((scope) => scope.scope_name !== 'im:resource');
  const check = evaluateScopes(listed, requirementsFor({}));
  assert.equal(check.complete, true);
  assert.deepEqual(check.missingRequired, []);
  // The grant list above carries `im:message:send_as_bot`, which sends but does
  // not allow reactions, so the reaction mark is optional-and-missing here too.
  assert.deepEqual(check.missingOptional, ['message.reaction', 'resource.download']);
  // Switching reactions off removes the requirement instead of reporting it.
  const noReactions = evaluateScopes(listed, requirementsFor({ reactions: false }));
  assert.deepEqual(noReactions.missingOptional, ['resource.download']);
  // A tenant that granted the broad message scope satisfies it.
  const withMessage = evaluateScopes(
    [...listed, { scope_name: 'im:message', grant_status: 1, scope_type: 'tenant' }],
    requirementsFor({}),
  );
  assert.equal(withMessage.requirements.find((entry) => entry.key === 'message.reaction').satisfied, true);
});

test('a granted tenant entry wins over a pending duplicate of the same name', () => {
  const scopes = normalizeScopes([
    { scope_name: 'cardkit:card:write', grant_status: 2, scope_type: 'tenant' },
    { scope_name: 'cardkit:card:write', grant_status: 1, scope_type: 'tenant' },
  ]);
  assert.equal(scopes.get('cardkit:card:write').grantStatus, 1);
});

test('the console link is the same deep link Feishu uses in permission errors', () => {
  const base = consoleBaseUrl('feishu', 'cli_a1b2c3d4e5f67890');
  assert.equal(base, 'https://open.feishu.cn/app/cli_a1b2c3d4e5f67890/auth');
  assert.equal(
    scopeConsoleUrl(base, 'im:chat:readonly'),
    'https://open.feishu.cn/app/cli_a1b2c3d4e5f67890/auth?q=im%3Achat%3Areadonly&op_from=openapi',
  );
  assert.equal(consoleBaseUrl('lark', 'cli_x'), 'https://open.larksuite.com/app/cli_x/auth');
  assert.equal(consoleBaseUrl('feishu', ''), '');
  assert.equal(scopeConsoleUrl('', 'im:message'), '');
});

test('app ids are masked for display but recognizable', () => {
  assert.equal(maskAppId('cli_a1b2c3d4e5f67890'), 'cli_a1b2c…7890');
  assert.equal(maskAppId('short'), 'short');
  assert.equal(maskAppId(''), '');
});

test('Feishu failures are readable from both SDK shapes', () => {
  const axiosLike = Object.assign(new Error('Request failed with status code 400'), {
    response: {
      status: 400,
      data: {
        code: 212003,
        msg: 'approval over limit',
        error: { log_id: 'log-1', troubleshooter: 'see docs', helps: [{ url: 'https://x' }] },
      },
    },
  });
  const details = feishuErrorDetails(axiosLike);
  assert.equal(details.status, 400);
  assert.equal(details.code, 212003);
  assert.equal(details.message, 'approval over limit');
  assert.equal(details.logId, 'log-1');
  assert.equal(details.helps.length, 1);

  // Our own response-envelope check attaches the body as `data`.
  const envelopeError = Object.assign(new Error('feishu: scope.list failed'), {
    data: { code: 212100, msg: 'app not install' },
  });
  assert.equal(feishuErrorDetails(envelopeError).code, 212100);
  assert.equal(feishuErrorDetails(envelopeError).message, 'app not install');
  assert.equal(feishuErrorDetails(null).code, null);
});

test('the documented scope.apply outcomes are classified', () => {
  const outcome = (code, msg) => applyErrorOutcome({ response: { status: 400, data: { code, msg } } });
  assert.equal(outcome(212001, 'only super scope unauthorized').code, 'super-scope');
  assert.equal(outcome(212002, 'unauthorized scopes were empty').code, 'no-pending');
  assert.equal(outcome(212003, 'approval over limit').code, 'over-limit');
  assert.equal(outcome(212004, 'duplicate apply').code, 'duplicate');
  assert.equal(outcome(212002, '').handled, true);
  const unknown = outcome(999999, 'boom');
  assert.equal(unknown.handled, false);
  assert.equal(unknown.code, 'failed');
  assert.equal(unknown.message, 'boom');
});
