'use strict';
const assert=require('node:assert/strict');
const catalog=require('../public/entity-catalog.js');
const groups=require('../public/entity-groups.js');
const source=require('node:fs').readFileSync(require.resolve('../public/app.js'),'utf8');
const ui={catalog};
require('node:vm').runInNewContext(source.slice(source.indexOf('const keyFor='),source.indexOf('const originTime='))+';this.origin=originLabel;',ui);

const pits=[1,2,3].map(x=>({prefab:'toadstool_cap',x,z:7,isBoss:true,nativeKind:'boss',toadstoolState:'present',toadstoolScale:[1,1,1]}));
const boss={prefab:'toadstool',x:42,z:-8,source:'loaded-scene-object'};
const server=require('../server.cjs').createApp({maps:{getMap:id=>({entities:id==='pits'?pits:[...pits,boss]})}});
server.listen(0,'127.0.0.1',async()=>{
  try{
    for(const id of ['pits','both']){
      const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/maps/'+id);
      assert.equal(response.status,200);
      const {entities}=await response.json();
      const rows=groups.build(entities,{describe:ui.descriptor});
      assert.equal(rows.length,id==='pits'?1:2);
      const spawn=rows.find(r=>r.category==='boss-spawn');
      assert.match(spawn.label,/刷新点/);
      assert.equal(spawn.iconName,'toadstool_hole');
      assert.deepEqual(spawn.entities.map(e=>e.x),[1,2,3]);
      assert.ok(spawn.entities.every(e=>e.category==='boss-spawn'&&ui.origin(e)==='刷新点'&&!e.defaultSelected));
      assert.deepEqual([...groups.selection(rows,{}).prefabs],id==='pits'?[]:['toadstool']);
      if(id==='both'){
        const actual=rows.find(r=>r.category==='boss');
        assert.match(actual.label,/实体/);
        assert.notEqual(actual.iconName,spawn.iconName);
        assert.deepEqual(actual.entities.map(e=>[e.x,e.z,ui.origin(e)]),[[42,-8,'本次实采']]);
        assert.equal(ui.origin({...boss,source:'world-prefab'}),'缓存位置');
      }
    }
  }finally{server.close();}
});
