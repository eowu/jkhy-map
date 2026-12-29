// Integration check with MuMu running and the game installed.
const assert = require('node:assert/strict');
const { discoverDevices } = require('../lib/devices.cjs');
discoverDevices().then(({ devices, diagnostics }) => {
  const vm = devices.find(d => d.installed && d.adbPath?.endsWith('/tools/adb'));
  assert(vm, JSON.stringify(diagnostics));
  assert(vm.adbPort > 0 && vm.adbPort < 65536 && vm.running);
  console.log(vm.name, vm.adbPort);
});
