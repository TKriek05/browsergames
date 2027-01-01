// After a kick or a closed room a tv gets a new tv room (with pairing code),
// never a plain room it cannot pair with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newRoomChoice, NEW_ROOM_LABEL } from '../public/js/error-actions.js';

test('error message: a tv makes a new tv room, else the game or the game list', () => {
  assert.equal(newRoomChoice({ tv: true, gameAvailable: true }), 'tv');
  assert.equal(newRoomChoice({ tv: true, gameAvailable: false }), 'tv');
  assert.equal(newRoomChoice({ tv: false, gameAvailable: true }), 'game');
  assert.equal(newRoomChoice({ tv: false, gameAvailable: false }), 'hub');
  assert.equal(newRoomChoice(), 'hub');
  for (const k of ['tv', 'game', 'hub']) assert.ok(NEW_ROOM_LABEL[k]);
});

test('the hub wires the tv choice to "Speel op dit scherm" and asks before tv mode is reset', () => {
  const hub = readFileSync('public/js/hub.js', 'utf8');
  const body = hub.slice(hub.indexOf('function errorMessage('), hub.indexOf('function goHub('));
  assert.match(body, /newRoomChoice\(\{ tv: isTv\(\)/, 'the choice reads tv mode while it is still on');
  assert.match(body, /tv: \(\) => playOnScreen\(\)/);
  assert.doesNotMatch(body, /goHub\(\);\s*\n\s*const choice/, 'no goHub (which ends tv mode) before the choice');
});
