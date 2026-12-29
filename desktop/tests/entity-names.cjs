'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'entity-names-'));
const namesFile=path.join(dir,'names.json');
const server=require('../server.cjs').createApp({namesFile});
server.listen(0,'127.0.0.1',async()=>{
  try{
    const url='http://127.0.0.1:'+server.address().port+'/api/entity-names';
    const save=(prefab,name)=>fetch(url,{method:'POST',body:JSON.stringify({prefab,name})});
    assert.deepEqual(await (await fetch(url)).json(),{});
    for(const prefab of ['homemolelight','cave_network'])assert.equal((await save(prefab,'测试名称')).status,200);
    for(const [key,name] of [['toadstool_cap','实体'],['homemolelight',' '],['cave_network','a'.repeat(49)],['','a']])
      assert.equal((await save(key,name)).status,400);
    assert.equal((await save('homemolelight','')).status,200);
    assert.deepEqual(JSON.parse(fs.readFileSync(namesFile)),{cave_network:'测试名称'});
    assert.deepEqual(await (await fetch(url)).json(),{cave_network:'测试名称'});
  }finally{server.close();fs.rmSync(dir,{recursive:true,force:true});}
});
