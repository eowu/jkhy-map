'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const run = promisify(execFile);
const DIRECTORY = '/sdcard/Android/data/com.fullmapvision.mobile/files/web-sync';

function createMobileSync({config, archives, stateFile, execute = run}) {
  let pending;
  async function sync() {
    if (!config.mobileSync) return {enabled: false};
    const {adbPath, serial} = config.mobileSync;
    if (typeof adbPath !== 'string' || !/^127\.0\.0\.1:\d{1,5}$/.test(serial)) throw Error('手机同步 ADB 配置无效');
    const adb = async args => (await execute(adbPath, args, {timeout: 8000, maxBuffer: 80 * 1024 * 1024, encoding: 'utf8'})).stdout;
    try {
      await adb(['connect', serial]);
      await adb(['-s', serial, 'get-state']);
    } catch { return {enabled: true, connected: false, imported: 0}; }
    let names;
    try { names = await adb(['-s', serial, 'shell', 'ls', DIRECTORY]); }
    catch { return {enabled: true, connected: true, imported: 0}; }
    let known = {};
    try { known = JSON.parse(fs.readFileSync(stateFile, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    let imported = 0;
    const errors = [];
    for (const name of names.trim().split(/\s+/).filter(name => /^[a-f0-9]{24}\.json$/.test(name))) {
      try {
        const data = await adb(['-s', serial, 'exec-out', 'cat', DIRECTORY + '/' + name]);
        const hash = crypto.createHash('sha256').update(data).digest('hex');
        const key = serial + '/' + name;
        if (known[key] === hash) continue;
        const map = JSON.parse(data);
        if (map.id + '.json' !== name) throw Error('同步文件与地图标识不一致');
        archives.importBundle({format: 'fullmapvision-archive', version: 1, maps: [map]});
        known[key] = hash;
        fs.mkdirSync(path.dirname(stateFile), {recursive: true});
        const temporary = stateFile + '.tmp';
        fs.writeFileSync(temporary, JSON.stringify(known));
        fs.renameSync(temporary, stateFile);
        imported++;
      } catch (error) { errors.push({file: name, message: error.message}); }
    }
    return {enabled: true, connected: true, imported, errors};
  }
  return () => pending || (pending = sync().finally(() => { pending = null; }));
}
module.exports = {createMobileSync};
