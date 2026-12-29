'use strict';
const assert = require('node:assert/strict');
const {readPointer, address, ensureRange} = require('../lib/live-memory.cjs');
const {createMobileSession} = require('../../mobile/collector/probe.cjs');

function fixture(tagged) {
  const base = 0x100000n, memory = Buffer.alloc(16384), tag = tagged ? 0xb400000000000000n : 0n;
  const offset = a => { assert(a >= base && a < base + BigInt(memory.length), 'tagged or invalid address reached reader'); return Number(a - base); };
  const pointer = (a, value) => memory.writeBigUInt64LE(value ? value | tag : 0n, offset(a));
  const u64 = (a, value) => memory.writeBigUInt64LE(value, offset(a));
  const u32 = (a, value) => memory.writeUInt32LE(value, offset(a));
  const got=base+0x200n, klass=base+0x300n, statics=base+0x400n, app=base+0x500n;
  const data=base+0x600n, level=base+0x700n, tiles=base+0x800n, bounds=base+0xa00n;
  const lm=base+0xb00n, world=base+0xc00n, manager=base+0xd00n, painter=base+0xe00n;
  const tileClass=base+0xf00n, gameName=base+0x1100n, tileName=base+0x1200n;
  pointer(base+0x100n,got); pointer(got,klass); pointer(klass+16n,gameName); pointer(klass+184n,statics);
  memory.write('GameApp\0',offset(gameName)); pointer(statics+48n,app);
  pointer(app+144n,data); pointer(data+16n,level); pointer(level+160n,tiles);
  pointer(tiles,tileClass); pointer(tileClass+16n,tileName); memory.write('TileInfo[,]\0',offset(tileName));
  pointer(tiles+16n,bounds); u64(tiles+24n,6n); u64(bounds,3n); u64(bounds+16n,2n);
  pointer(app+192n,lm); pointer(lm+104n,world); pointer(world+16n,manager); pointer(manager+32n,painter);
  memory[offset(painter+40n)] = 1; u32(level+44n,1);
  const read = async (a,n) => n ? Buffer.from(memory.subarray(offset(a),offset(a)+n)) : Buffer.alloc(0);
  const reader = {read, readMany: ranges => Promise.all(ranges.map(r=>read(r.address,r.length))), maps: async()=>[{path:'libil2cpp.so',startHex:'0x100000',size:memory.length,offset:0}]};
  return {reader, corruptCount:()=>u64(tiles+24n,0xb400000000000006n)};
}
(async()=>{
  const bytes=Buffer.alloc(8); bytes.writeBigUInt64LE(0xb400007972ad8170n);
  assert.equal(readPointer(bytes),0x7972ad8170n);
  assert.equal(bytes.readBigUInt64LE(),0xb400007972ad8170n);
  assert.throws(()=>address(-1n));
  assert.throws(()=>ensureRange([],0x1000n,8),{code:'MEMORY_RANGE_UNMAPPED'});
  let previous;
  for (const tagged of [false,true]) {
    const f=fixture(tagged), session=createMobileSession({reader:f.reader,profile:{gameAppRva:0x100n,libraryName:'libil2cpp.so'},pid:1});
    const p=await session.probe(), t=await session.terrain(p);
    assert.equal(p.width,3); assert.equal(p.height,2); assert.equal(t.data.length,192);
    if(previous) assert.equal(p.worldKey,previous.worldKey);
    previous=p;
    f.corruptCount(); await assert.rejects(session.probe(),{code:'WORLD_NOT_READY'});
  }
  console.log('ARM64 pointer traversal checks passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
