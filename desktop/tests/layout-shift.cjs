'use strict';
const assert=require('node:assert/strict');
const {gameSlots:slotsForPlatform}=require('../lib/live-session.cjs');
const gameSlots=size=>slotsForPlatform(size,'darwin');
const baseline=109928448,original=gameSlots(baseline);
for(const delta of [-8192,4096,32768]){
  const slots=gameSlots(baseline+delta);
  assert.deepEqual(slots.slice(17),original);
  assert.equal(slots[0],original[0]+BigInt(delta));
  assert.equal(new Set(slots.slice(0,17)).size,17);
  assert.ok(slots.slice(0,17).every(x=>x>=slots[0]-64n&&x<=slots[0]+64n));
}
for(const size of [0,undefined,baseline+1,baseline+2097152])assert.deepEqual(gameSlots(size),original);
assert.deepEqual(slotsForPlatform(109989888,'win32'),[0x7421248n,0x6f38c90n,...original]);
