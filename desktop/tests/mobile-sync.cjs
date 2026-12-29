'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createMobileSync} = require('../lib/mobile-sync.cjs');
(async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-sync-'));
  try {
    const id = 'a'.repeat(24), name = id + '.json';
    let calls = 0, offline = false, reject = false;
    let map = {id, capturedAt: 'one'};
    const config = {mobileSync: {adbPath: 'test-adb', serial: '127.0.0.1:16384'}};
    const execute = async (_, args) => {
      if (offline) throw Error('offline');
      if (args.includes('ls')) return {stdout: name + '\n../invalid.json\n'};
      if (args.includes('cat')) return {stdout: JSON.stringify(map)};
      return {stdout: 'device'};
    };
    const archives = {importBundle(bundle) { if (reject) throw Error('invalid snapshot'); calls++; assert.equal(bundle.maps[0].id, id); }};
    const make = () => createMobileSync({config, archives, execute, stateFile: path.join(directory, 'state.json')});
    const sync = make();
    assert.equal((await sync()).imported, 1);
    assert.equal((await make()()).imported, 0); // Persisted duplicate detection.
    map.capturedAt = 'two'; reject = true;
    assert.equal((await sync()).errors.length, 1);
    reject = false;
    assert.equal((await sync()).imported, 1); // Failed imports remain retryable.
    offline = true;
    assert.equal((await sync()).connected, false);
    assert.equal(calls, 2);
    console.log('Mobile sync checks passed');
  } finally { fs.rmSync(directory, {recursive: true, force: true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
