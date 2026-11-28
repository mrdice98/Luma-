import test from 'node:test';
import assert from 'node:assert/strict';
import { computerEngine } from '../server/engine/computerEngine.js';
import { selfRepairEngine } from '../server/engine/selfRepairEngine.js';
import { memoryEngine } from '../server/engine/memoryEngine.js';
import { skillEngine } from '../server/engine/skillEngine.js';
import { telegramService } from '../server/connectors/telegramService.js';

test('1. Computer Use Engine - Permissions & Emergency Stop', async () => {
  const state = computerEngine.getState();
  assert.equal(state.emergencyStopped, false);

  // Trigger Emergency Stop
  computerEngine.triggerEmergencyStop();
  assert.equal(computerEngine.getState().emergencyStopped, true);

  // Ensure action is blocked when emergency stop is active
  await assert.rejects(async () => {
    await computerEngine.executePowerShell('Get-Process');
  }, /halted by Emergency Stop/);

  // Resume operations
  computerEngine.resumeOperations();
  assert.equal(computerEngine.getState().emergencyStopped, false);
});

test('2. Self-Repair Engine - Project Diagnostics & Git Checkpointing', async () => {
  const diagnosis = await selfRepairEngine.runProjectDiagnosis();
  assert.equal(typeof diagnosis.hasErrors, 'boolean');
  assert.ok(Array.isArray(diagnosis.typeErrors));

  const tag = await selfRepairEngine.createGitCheckpoint('test_checkpoint');
  assert.ok(tag.startsWith('repair_chk_') || tag.startsWith('local_backup_'));
});

test('3. Growing Memory Engine - Persistent Categories & Pinning', () => {
  const mem = memoryEngine.saveMemory({
    category: 'trading',
    source: 'unit_test',
    content: 'Always maintain 1:2 risk to reward on EUR/USD breakout trades',
    confidence: 0.95,
    isPinned: false,
    isApproved: true,
  });

  assert.ok(mem.id);
  assert.equal(mem.category, 'trading');

  // Toggle pin
  const pinnedOk = memoryEngine.togglePin(mem.id);
  assert.equal(pinnedOk, true);

  const searchResults = memoryEngine.search('EUR/USD', 'trading');
  assert.ok(searchResults.length > 0);
  assert.equal(searchResults[0].isPinned, true);

  // Clean up
  memoryEngine.deleteMemory(mem.id);
});

test('4. Self-Improving Skill Library - Listing & Toggling', () => {
  const skills = skillEngine.listSkills();
  assert.ok(skills.length >= 4);

  const firstSkill = skills[0];
  const originalState = firstSkill.isEnabled;

  const toggledOk = skillEngine.toggleSkill(firstSkill.id);
  assert.equal(toggledOk, true);

  const updatedSkills = skillEngine.listSkills();
  const found = updatedSkills.find((s) => s.id === firstSkill.id);
  assert.equal(found?.isEnabled, !originalState);

  // Revert toggle
  skillEngine.toggleSkill(firstSkill.id);
});

test('5. Telegram Assistant - Allowlist Security Enforcement', async () => {
  telegramService.updateConfig({
    allowedUserIds: ['987654321'],
  });

  // Attempt command from unauthorized user
  const unauthResult = await telegramService.handleIncomingMessage('111111111', 'Attacker', 'Execute trade');
  assert.equal(unauthResult.authorized, false);
  assert.ok(unauthResult.reply.includes('Access Denied'));

  // Attempt command from authorized user
  const authResult = await telegramService.handleIncomingMessage('987654321', 'AuthorizedTrader', 'Check market status');
  assert.equal(authResult.authorized, true);
  assert.ok(authResult.reply.includes('Task received'));
});
