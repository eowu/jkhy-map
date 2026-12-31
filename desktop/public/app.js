'use strict';
(() => {
const $=id=>document.getElementById(id),canvas=$('map-canvas'),context=canvas.getContext('2d',{alpha:true}),stage=$('map-stage'),catalog=window.MapEntityCatalog||{};
const groupsApi=window.MapEntityGroups;
const shieldsApi=window.MapEntityShields||null;
const defaults=new Set(['sculpture_knighthead','sculpture_bishophead','sculpture_rooknose','sculpture_knight','sculpture_bishop','sculpture_rook','sculpture_knightbody','sculpture_bishopbody','sculpture_rookbody']);
let saved;try{saved=JSON.parse(localStorage.getItem('fullmapvision.selection.v3')||'null');}catch{}
const state={archives:[],archive:null,map:null,layer:null,archiveQuery:'',query:'',source:['current-scan','cached-layout'].includes(saved?.source)?saved.source:'all',selected:new Set(),types:[],prefs:prefs(saved),art:null,terrain:null,overview:null,images:new Map(),icons:new Map(),chunks:new Map(),regions:[],view:{x:0,y:0,scale:1,fitScale:1},width:0,height:0,dpr:1,frame:0,point:null,drag:null,busy:false,request:0,limit:60,layers:{textures:true,labels:true,regions:true,routes:true,grid:false},dialog:null,menu:null,archiveEditing:false,archiveOrder:(()=>{try{const value=JSON.parse(localStorage.getItem('fullmapvision.desktop.archiveOrder.v1')||'[]');return Array.isArray(value)?value.filter(id=>typeof id==='string').slice(0,1000):[];}catch{return[];}})()};
const renderer=window.MapRenderer.create({imageFor,iconUrl,onReady:scheduleRender});
let visibleCache=null,groundCache=new Map(),exportBusy=false;
const n=v=>Number.isFinite(Number(v))?Number(v):0,num=v=>n(v).toLocaleString('zh-CN');
function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;}
function shieldBadge(entity){const s=entity?._shield;if(!s)return null;const b=node('span','shield-badge',s.badge);b.style.setProperty('--shield-color',s.color);b.title=`元素盾：${s.label}`;return b;}
const mapGlyph='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg>';
function mapIcon(cls){const e=node('span',cls);e.innerHTML=mapGlyph;return e;}
function time(v,short=false){const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString('zh-CN',{timeZone:'Asia/Hong_Kong',...(short?{}:{year:'numeric'}),month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'未记录时间';}
const keyFor=e=>String(e.prefab||e.iconName||e.type||'unknown');
function labelFor(e){const value=catalog.labelFor?.(e);if(value&&/[\u3400-\u9fff]/.test(value))return value;const old=e?.label||e?.name;return old&&/[\u3400-\u9fff]/.test(old)&&!/[a-zA-Z_]/.test(old)?old:'未识别物件';}
function descriptor(e){const key=typeof e==='string'?e:keyFor(e),d={...(catalog.get?.(key)||{prefab:key,label:typeof e==='string'?'未识别物件':labelFor(e),category:'other',defaultSelected:defaults.has(key),iconName:key})};if(typeof e==='object'&&!d.fixedRole){if(e.isBoss||e.nativeKind==='boss'){d.category='boss';d.defaultSelected=true;}else if(e.isCreature||e.nativeKind==='creature'){if(!/boss/.test(d.category))d.category='creature';}}return d;}
const isDefault=key=>catalog.defaultSelected?!!catalog.defaultSelected(key):!!descriptor(key).defaultSelected;
function categoryName(v){const names={marble:'可疑大理石','marble-base':'大理石基座',base:'大理石基座',boss:'首领', 'boss-spawn':'首领刷新点',creature:'生物',spawn:'生物刷新点',resource:'常见物资',teleport:'传送与洞穴',landmark:'特殊地标',other:'其他物件',unknown:'其他物件'};return names[v]||(/[\u3400-\u9fff]/.test(v||'')?v:'其他物件');}
const observation=e=>e.observationType||(e.source==='loaded-scene-object'?'current-scan':'cached-layout');
const isSpawn=e=>/^(?:boss-)?spawn$|刷新点|生成点/.test(descriptor(e).category||'')||/_spawner$/.test(keyFor(e));
const originLabel=e=>isSpawn(e)?'刷新点':observation(e)==='current-scan'?'本次实采':'缓存位置';
const originTime=e=>e.observedAt||e.cachedAt||state.map?.entityScope?.capturedAt||state.map?.capturedAt;
function layerKind(l){return l.layer||(typeof l.inDSTCave==='boolean'?(l.inDSTCave?'underground':'surface'):typeof l.source?.inDSTCave==='boolean'?(l.source.inDSTCave?'underground':'surface'):'unknown');}
const layerLabel=k=>({surface:'主世界',underground:'地下',home:'家园',unknown:'未识别图层'})[k]||'未识别图层';
const difficultyLabel=v=>['轻松','普通','困难','噩梦'][Number(v)]??(Number.isInteger(Number(v))?`未识别（${Number(v)}）`:'未记录');
const worldTypeLabel=s=>Number(s?.levelType)===1?'沙盒世界':Number(s?.levelType)===3?'家园':Number.isFinite(Number(s?.levelType))?`其他世界（${Number(s.levelType)}）`:'世界';
const settingDifficultyLabel=s=>Number(s?.levelType)===3?'—（家园）':difficultyLabel(s?.difficulty);
function layers(a){const v=a.layers||[];return Array.isArray(v)?v:Object.entries(v).flatMap(([layer,m])=>m?[{...m,layer:m.layer||layer}]:[]);}
function prefs(v){const out={mode:['all','none','default'].includes(v?.mode)?v.mode:'default',types:{},categories:{}};for(const [k,x]of Object.entries(v?.types||{}).slice(0,4096))if(typeof x==='boolean'&&k.length<1024)out.types[k]=x;for(const[k,x]of Object.entries(v?.categories||{}))if(typeof x==='boolean'&&k.length<100)out.categories[k]=x;return out;}
function savePrefs(){try{localStorage.setItem('fullmapvision.selection.v3',JSON.stringify({...state.prefs,source:state.source}));}catch{}}
function typeEnabled(t){return groupsApi.enabled(t,state.prefs);}
function applyPrefs(){state.selected=new Set(state.types.filter(typeEnabled).map(t=>t.key));}
let toastTimer;function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3200);$('live-status').textContent=text;}
async function api(url,options={}){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),options.timeout||180000);try{const response=await fetch(url,{...options,signal:ctl.signal,headers:{Accept:'application/json',...options.headers}});let data;try{data=await response.json();}catch{throw Error('本地服务返回异常，请重新启动地图工具。');}if(!response.ok)throw Error(data.message||'操作未完成，请稍后重试。');return data;}catch(e){if(e.name==='AbortError')throw Error('读取时间较长，请稍后重试。');if(e instanceof TypeError)throw Error('无法连接本地服务，请先启动地图工具。');throw e;}finally{clearTimeout(timer);}}
function saveArchiveOrder(){try{localStorage.setItem('fullmapvision.desktop.archiveOrder.v1',JSON.stringify(state.archiveOrder));}catch{}}
function normalizeArchiveOrder(){
  const known=new Set(state.archives.map(archive=>archive.id)),order=[];
  for(const id of state.archiveOrder)if(known.has(id)&&!order.includes(id))order.push(id);
  for(const archive of state.archives)if(!order.includes(archive.id))order.push(archive.id);
  const changed=order.length!==state.archiveOrder.length||order.some((id,index)=>id!==state.archiveOrder[index]);
  state.archiveOrder=order;if(changed)saveArchiveOrder();
  const at=new Map(order.map((id,index)=>[id,index]));
  state.archives.sort((a,b)=>(at.get(a.id)??9999)-(at.get(b.id)??9999));
}
function moveArchiveBefore(id,targetId,after=false){
  if(id===targetId)return false;
  const before=state.archives.map(archive=>archive.id),ids=[...before],from=ids.indexOf(id);
  if(from<0||!ids.includes(targetId))return false;
  ids.splice(from,1);let at=ids.indexOf(targetId);if(at<0)return false;if(after)at++;
  ids.splice(at,0,id);if(ids.join(',')===before.join(','))return false;
  const byId=new Map(state.archives.map(archive=>[archive.id,archive]));
  state.archives=ids.map(key=>byId.get(key));state.archiveOrder=ids;saveArchiveOrder();renderArchives();return true;
}
function startArchiveDrag(event,archive,handle,card){
  if(!state.archiveEditing||!event.isPrimary||(event.pointerType==='mouse'&&event.button!==0))return;
  event.preventDefault();
  const list=$('archive-list'),startY=event.clientY;
  let pointerY=startY,target=null,frame=0,active=true;
  card.classList.add('dragging');handle.classList.add('active');
  try{handle.setPointerCapture(event.pointerId);}catch{}
  function update(){
    frame=0;if(!active)return;
    const bounds=list.getBoundingClientRect();
    if(pointerY<bounds.top+58)list.scrollTop-=10;else if(pointerY>bounds.bottom-58)list.scrollTop+=10;
    card.style.transform=`translateY(${pointerY-startY}px)`;target=null;
    list.querySelectorAll('.drop-before,.drop-after').forEach(other=>other.classList.remove('drop-before','drop-after'));
    if(Math.abs(pointerY-startY)<8)return;
    let best=Infinity;
    for(const other of list.querySelectorAll('.archive-card')){
      if(other===card)continue;const rect=other.getBoundingClientRect(),middle=(rect.top+rect.bottom)/2,distance=Math.abs(pointerY-middle);
      if(distance<best){best=distance;target={id:other.dataset.archiveId,after:pointerY>middle};}
    }
    if(target){const marked=[...list.querySelectorAll('.archive-card')].find(other=>other.dataset.archiveId===target.id);marked?.classList.add(target.after?'drop-after':'drop-before');}
  }
  function cleanup(){
    active=false;if(frame)cancelAnimationFrame(frame);card.style.transform='';card.classList.remove('dragging');handle.classList.remove('active');
    list.querySelectorAll('.drop-before,.drop-after').forEach(other=>other.classList.remove('drop-before','drop-after'));
    handle.removeEventListener('pointermove',onMove);handle.removeEventListener('pointerup',onUp);handle.removeEventListener('pointercancel',onCancel);
    try{handle.releasePointerCapture(event.pointerId);}catch{}
  }
  function onMove(moveEvent){if(moveEvent.pointerId!==event.pointerId)return;pointerY=moveEvent.clientY;if(!frame)frame=requestAnimationFrame(update);}
  function onUp(upEvent){if(upEvent.pointerId!==event.pointerId)return;pointerY=upEvent.clientY;update();const chosen=target;cleanup();if(chosen&&moveArchiveBefore(archive.id,chosen.id,chosen.after)){toast('存档顺序已保存');requestAnimationFrame(()=>document.querySelector(`.archive-card[data-archive-id="${archive.id}"] .drag-handle`)?.focus());}}
  function onCancel(cancelEvent){if(cancelEvent.pointerId!==event.pointerId)return;cleanup();renderArchives();}
  handle.addEventListener('pointermove',onMove);handle.addEventListener('pointerup',onUp);handle.addEventListener('pointercancel',onCancel);
}
function handleArchiveDragKey(event,archive){
  if(!state.archiveEditing||(event.key!=='ArrowUp'&&event.key!=='ArrowDown'))return;
  const ids=[...document.querySelectorAll('#archive-list .archive-card')].map(card=>card.dataset.archiveId),at=ids.indexOf(archive.id),next=at+(event.key==='ArrowUp'?-1:1);
  if(next<0||next>=ids.length)return;event.preventDefault();
  if(moveArchiveBefore(archive.id,ids[next],event.key==='ArrowDown'))requestAnimationFrame(()=>document.querySelector(`.archive-card[data-archive-id="${archive.id}"] .drag-handle`)?.focus());
}
const errorText=e=>/[\u3400-\u9fff]/.test(e.message||'')?e.message:'操作未完成，请检查设备连接后重试。';
const normalize=v=>(v.archives||[]).filter(a=>a?.id).map(a=>({...a,name:String(a.name||a.originalName||'未命名存档'),layers:layers(a)}));
async function refreshArchives({selectFirst=false}={}){state.archives=normalize(await api('/api/archives'));normalizeArchiveOrder();if(state.archive){state.archive=state.archives.find(a=>a.id===state.archive.id)||null;if(!state.archive)clearMap();}renderArchives();renderDevices();if(selectFirst&&!state.archive&&state.archives.length){let last;try{last=localStorage.getItem('fullmapvision.last-archive');}catch{}await openArchive(state.archives.find(a=>a.id===last)||state.archives[0]);}return state.archives;}
function renderDevices(){const s=$('scan-device'),old=s.value;s.replaceChildren();const a=node('option','','自动识别当前设备');a.value='';s.append(a);const devices=new Map(state.archives.filter(a=>a.deviceId).map(a=>[a.deviceId,a.deviceName||'已保存设备']));for(const[id,name]of devices){const o=node('option','',name);o.value=id;s.append(o);}if(devices.has(old))s.value=old;}
function renderArchives(){
  const list=$('archive-list');list.replaceChildren();$('archive-count').textContent=num(state.archives.length);
  const editButton=$('archive-edit');if(editButton){editButton.disabled=!state.archives.length;editButton.textContent=state.archiveEditing?'完成':'编辑';editButton.setAttribute('aria-pressed',String(state.archiveEditing));}
  const editHint=$('archive-edit-hint');if(editHint)editHint.hidden=!state.archiveEditing;
  const query=state.archiveQuery.toLocaleLowerCase(),found=state.archives.filter(a=>`${a.name} ${a.deviceName||''}`.toLocaleLowerCase().includes(query));
  if(!found.length){const empty=node('div','list-empty');empty.append(node('strong','',state.archives.length?'没有匹配的存档':'还没有本地存档'),node('span','',state.archives.length?'换个名称试试。':'进入游戏地图后，点击右上角「扫描并显示」，或点上方「导入存档」。'));list.append(empty);return;}
  for(const a of found){
    const card=node('article','archive-card');card.dataset.archiveId=a.id;card.classList.toggle('active',state.archive?.id===a.id);if(state.archiveEditing)card.classList.add('editing');
    const main=node('div','archive-main');
    if(state.archiveEditing){
      const handle=node('button','drag-handle');handle.type='button';handle.title='拖动调整顺序；方向键也可移动';handle.setAttribute('aria-label',`拖动排序：${a.name}`);handle.append(node('span','drag-dots','⋮⋮'));
      handle.addEventListener('pointerdown',event=>startArchiveDrag(event,a,handle,card));handle.addEventListener('keydown',event=>handleArchiveDragKey(event,a));main.append(handle);
    }
    const open=node('button','archive-open');open.type='button';open.setAttribute('aria-label',`打开 ${a.name}`);open.setAttribute('aria-pressed',String(state.archive?.id===a.id));open.append(mapIcon('archive-icon'));const body=node('span','archive-body');body.append(node('span','archive-name',a.name),node('span','archive-device',a.deviceName||'本地离线存档'));
    const badges=node('span','archive-layer-badges');for(const kind of ['surface','underground']){const exists=layers(a).some(l=>layerKind(l)===kind||kind==='surface'&&layerKind(l)==='home');badges.append(node('span',exists?'':'missing',`${kind==='surface'?'主世界':'地下'}${exists?' · 已保存':' · 未采集'}`));}body.append(badges);open.append(body);open.addEventListener('click',()=>{if(!state.archiveEditing)openArchive(a);});main.append(open);card.append(main);
    if(!state.archiveEditing){
      const toggle=node('button','icon-button archive-menu-button','⋯');toggle.type='button';toggle.setAttribute('aria-label',`管理存档 ${a.name}`);toggle.setAttribute('aria-expanded',String(state.menu===a.id));toggle.addEventListener('click',e=>{e.stopPropagation();state.menu=state.menu===a.id?null:a.id;renderArchives();});card.append(toggle);
      if(state.menu===a.id){const menu=node('div','archive-menu');menu.setAttribute('role','menu');const rename=node('button','','重命名');rename.addEventListener('click',()=>openDialog('rename',a));const phone=node('button','','导出到手机（JSON）');phone.type='button';phone.addEventListener('click',()=>exportArchiveJson(a));const exp=node('button','','导出PNG（当前图层）');exp.type='button';exp.disabled=exportBusy;exp.addEventListener('click',()=>exportMap(a));const del=node('button','danger','删除本地副本');del.addEventListener('click',()=>openDialog('delete',a));menu.append(rename,phone,exp,del);card.append(menu);}
    }
    const latest=a.updatedAt||a.capturedAt||layers(a).map(l=>l.capturedAt).filter(Boolean).sort().at(-1);if(latest)card.append(node('p','archive-updated',`${time(latest,true)} 保存`));list.append(card);
  }
}
function renderLayerTabs(){const tabs=$('world-tabs');tabs.replaceChildren();const list=state.archive?layers(state.archive):[],kinds=['surface','underground'];if(list.some(l=>layerKind(l)==='unknown'))kinds.push('unknown');for(const kind of kinds){const l=list.find(l=>layerKind(l)===kind||kind==='surface'&&layerKind(l)==='home'),b=node('button','world-tab');b.type='button';b.dataset.layer=kind;b.setAttribute('role','tab');b.classList.toggle('active',!!l&&state.layer?.id===l.id);b.setAttribute('aria-selected',String(!!l&&state.layer?.id===l.id));b.disabled=!l;b.append(document.createTextNode(l&&layerKind(l)==='home'?'家园':layerLabel(kind)),node('span','',l?'已保存':'未采集'));if(l)b.addEventListener('click',()=>openLayer(l));tabs.append(b);}}
async function openArchive(a){state.archive=a;state.menu=null;try{localStorage.setItem('fullmapvision.last-archive',a.id);}catch{}renderArchives();renderLayerTabs();const list=layers(a),l=list.find(x=>layerKind(x)==='surface')||list.find(x=>layerKind(x)==='home')||list[0];if(l)await openLayer(l);else{clearMap();$('map-title').textContent=a.name;$('empty-title').textContent='这份存档还没有地图';$('empty-description').textContent='进入游戏中的主世界或地下，再点击「扫描并显示」。';}openLibrary(false);}
async function openLayer(l){const request=++state.request;state.layer=l;resetPins();scheduleRender();renderLayerTabs();$('map-error').hidden=true;$('map-loading').hidden=false;try{const map=await api(`/api/worlds/${encodeURIComponent(l.deviceId||state.archive.deviceId)}/${encodeURIComponent(l.id)}`);if(request===state.request)displayMap(map,l);}catch(e){if(request===state.request){$('map-error-text').textContent=errorText(e);$('map-error').hidden=false;}}finally{if(request===state.request)$('map-loading').hidden=true;}}
function clearMap(){$('export-png').disabled=true;renderer.cancel();visibleCache=null;state.map=null;state.layer=null;loadPins();state.point=null;state.types=[];state.selected.clear();state.terrain=null;state.overview=null;state.chunks.clear();$('map-empty').hidden=false;$('map-error').hidden=true;$('map-controls').hidden=true;$('north-arrow').hidden=true;$('source-badge').hidden=true;$('map-caption').hidden=true;$('map-title').textContent='选择一份存档，开始探索';$('map-subtitle').textContent='或主动扫描设备当前已进入的地图';$('map-dimensions').textContent='未打开地图';renderLayerTabs();renderFilters();renderResults();scheduleRender();}
async function scanWorld(){if(state.busy)return;showPanel(null);state.busy=true;const request=++state.request,start=Date.now();$('scan-world').disabled=true;$('empty-scan').disabled=true;$('scan-device').disabled=true;$('scan-button-label').textContent='正在扫描…';scanStatus('loading','正在扫描当前世界','正在识别设备并只读采集。游戏保持在目标地图即可，已有快照继续保留。');const timer=setInterval(()=>$('scan-time').textContent=`${Math.floor((Date.now()-start)/1000)} 秒`,1000);try{const body={};if($('scan-device').value)body.deviceId=$('scan-device').value;const result=await api('/api/scan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(result.archives)state.archives=normalize({archives:result.archives});else await refreshArchives();const world=result.world,map=result.map;if(!world?.id||!map?.tiles)throw Error('扫描结果尚未保存为可查看地图，请重试。');let a=state.archives.find(a=>layers(a).some(l=>l.id===world.id));if(!a){await refreshArchives();a=state.archives.find(a=>layers(a).some(l=>l.id===world.id));}if(!a)throw Error('地图已读取，但没有找到对应本地存档。');renderDevices();if(request===state.request){state.archive=a;state.layer=layers(a).find(l=>l.id===world.id)||world;displayMap(map,state.layer);renderArchives();renderLayerTabs();openLibrary(false);}scanStatus('success','扫描完成，地图已保存',`${layerLabel(layerKind(world))} · ${num(map.width)} × ${num(map.height)} 格 · ${num(map.entities?.length||0)} 个物件 · ${((Date.now()-start)/1000).toFixed(1)} 秒`);toast(request===state.request?'扫描完成，已显示当前地图':'扫描结果已保存，可在左侧打开。');}catch(e){scanStatus('error','扫描未完成',errorText(e));toast('扫描未完成，已有地图继续保留。');}finally{clearInterval(timer);state.busy=false;$('scan-world').disabled=false;$('empty-scan').disabled=false;$('scan-device').disabled=false;$('scan-button-label').textContent='扫描并显示';}}
let scanTimer;
function scanStatus(kind,title,detail){const s=$('scan-status');clearTimeout(scanTimer);if(kind!=='loading')scanTimer=setTimeout(()=>s.hidden=true,kind==='error'?10000:3500);s.hidden=false;s.className='scan-status'+(kind==='loading'?'':' '+kind);$('scan-spinner').hidden=kind!=='loading';$('scan-status-title').textContent=title;$('scan-status-detail').textContent=detail;$('scan-time').textContent=kind==='loading'?'0 秒':'';}
function openDialog(mode,a){state.dialog={mode,archive:a};state.menu=null;renderArchives();$('dialog-title').textContent=mode==='rename'?'重命名存档':'删除本地副本？';$('dialog-description').textContent=mode==='rename'?'只修改本工具中的显示名称，不会修改游戏里的存档名称。':`将移除「${a.name}」在本工具中的地图副本与名称记录，不会删除游戏存档。副本会移入本项目回收目录，也可重新扫描导入。`;$('rename-label').hidden=mode!=='rename';$('archive-name-input').required=mode==='rename';$('archive-name-input').value=a.name;$('dialog-confirm').textContent=mode==='rename'?'保存名称':'删除本地副本';$('dialog-confirm').classList.toggle('danger',mode==='delete');$('dialog-error').hidden=true;$('archive-dialog').showModal();if(mode==='rename')setTimeout(()=>$('archive-name-input').select(),30);}
async function submitDialog(event){event.preventDefault();const a=state.dialog;if(!a)return;const b=$('dialog-confirm');b.disabled=true;$('dialog-error').hidden=true;try{const name=$('archive-name-input').value.trim();if(a.mode==='rename'&&!name)throw Error('请输入存档名称。');await api(`/api/archives/${encodeURIComponent(a.archive.id)}/${a.mode==='rename'?'rename':'delete'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a.mode==='rename'?{name}:{})});$('archive-dialog').close();await refreshArchives();if(state.archive&&state.map)renderMapInformation();toast(a.mode==='rename'?'名称已保存':'本地副本已移入回收目录');}catch(e){$('dialog-error').textContent=errorText(e);$('dialog-error').hidden=false;}finally{b.disabled=false;}}
function displayMap(map,l){$('export-png').disabled=exportBusy;const same=state.map?.id===map.id;state.map={...map,entities:Array.isArray(map.entities)?map.entities.map(e=>({...e})):[],routes:map.routes||[]};state.layer=l;loadPins();state.point=null;state.query='';$('entity-search').value='';state.limit=60;prepareEntities();buildTerrain();renderLayerTabs();renderFilters();renderResults();renderLegend();renderMapInformation();$('map-empty').hidden=true;$('map-error').hidden=true;$('map-loading').hidden=true;$('map-controls').hidden=false;$('north-arrow').hidden=false;$('source-badge').hidden=false;$('map-caption').hidden=false;if(!same)fitMap();else scheduleRender();}
let pins=[],pinKey=null,pinRaw=null,editingPin=null;
const pinButton=$('pin-mode'),pinDialog=$('pin-dialog');
let maxScale=60,calibrated=false,firstPixel=null;
const scaleDialog=$('scale-dialog'),shot=$('scale-shot');
function scaleKey(){return pinKey+'.maxPixelsPerTile';}
function restoreScale(){
  maxScale=60;calibrated=false;
  if(!pinKey)return;
  try{
    const pixels=Number(localStorage.getItem(scaleKey()));
    if(Number.isFinite(pixels)&&pixels>0){maxScale=pixels/devicePixelRatio;calibrated=true;}
  }catch{toast('无法读取缩放校准');}
}
function pixelsPerTile(a,b,p,q){
  const tiles=Math.hypot(a.tileX-b.tileX,a.tileY-b.tileY);
  const pixels=Math.hypot(p.x-q.x,p.y-q.y);
  if(!(tiles>=1&&pixels>=20))throw Error('两点太近，请选间隔至少一格、截图上相距至少 20 像素的地标');
  return pixels/tiles;
}
$('scale-start').onclick=()=>{
  if(!pinKey){toast('当前地图无法保存校准');return;}
  $('scale-file').value='';shot.hidden=true;firstPixel=null;
  $('scale-note').textContent='请选择本机同屏、未经缩放的游戏最大地图截图。图片仅在本地读取。';
  $('scale-clear').hidden=!calibrated;
  scaleDialog.showModal();
};
$('scale-file').onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  if(shot.src)URL.revokeObjectURL(shot.src);
  firstPixel=null;shot.hidden=true;
  shot.src=URL.createObjectURL(file);
};
shot.onload=()=>{shot.hidden=false;$('scale-note').textContent='请先点击截图上与 A 对应的地标中心';};
shot.onerror=()=>{$('scale-note').textContent='图片无法读取，请重新选择';};
scaleDialog.onclose=()=>{if(shot.src)URL.revokeObjectURL(shot.src);shot.removeAttribute('src');};
$('scale-close').onclick=()=>scaleDialog.close();
$('scale-clear').onclick=()=>{
  try{localStorage.removeItem(scaleKey());restoreScale();scaleDialog.close();zoom(1);}
  catch{$('scale-note').textContent='清除校准失败';}
};
shot.onclick=e=>{
  const r=shot.getBoundingClientRect(),p={x:(e.clientX-r.left)*shot.naturalWidth/r.width,y:(e.clientY-r.top)*shot.naturalHeight/r.height};
  if(!firstPixel){firstPixel=p;$('scale-note').textContent='再点击截图中与“目标”对应的位置';return;}
  try{
    const [a,t]=measure,pixels=pixelsPerTile(a,t,firstPixel,p);
    if(pixels/devicePixelRatio<state.view.fitScale)throw Error('换算比例比全图更小，请核对截图和选点');
    localStorage.setItem(scaleKey(),String(pixels));
    restoreScale();scaleDialog.close();setMeasure(null);
    state.view.x=state.width/2-t.tileX*maxScale;
    state.view.y=state.height/2-(state.map.height-t.tileY)*maxScale;
    state.view.scale=maxScale;scheduleRender();
    toast('已按截图设置最大缩放 · 每格 '+pixels.toFixed(2)+' 屏幕像素');
  }catch(err){firstPixel=null;$('scale-note').textContent=err.message+'。请重新从 A 开始。';}
};
let measure=null;
function setMeasure(points){
  measure=points;
  $('measure-mode').setAttribute('aria-pressed',String(!!points));
  $('measure-info').hidden=!points;
  canvas.style.cursor=points?'crosshair':'';
  scheduleRender();
  if(!points)return;
  $('scale-start').hidden=points.length!==2;
  const [a,t,b]=points;
  let text=!a?'点击地标 A，再点目标，可用游戏截图校准最大缩放':'点击目标位置，可选已有标记';
  if(t){
    const x=t.tileX-a.tileX,y=t.tileY-a.tileY;
    text=`A → 目标 · 直线 ${Math.hypot(x,y).toFixed(2)} 格 · 图上向${x<0?'左':'右'} ${Math.abs(x).toFixed(2)} 格，向${y<0?'下':'上'} ${Math.abs(y).toFixed(2)} 格\n`;
    if(!b)text+='再点第二个已知地标 B，用 AB 间距换算游戏内比例';
    else{
      const u=b.tileX-a.tileX,v=b.tileY-a.tileY,d=u*u+v*v;
      const along=(x*u+y*v)/d,side=(y*u-x*v)/d;
      text+=`面向 B，从 A ${along<0?'后退':'前进'} AB 的 ${Math.abs(along*100).toFixed(1)}%，再向${side<0?'右':'左'}垂直移动 AB 的 ${Math.abs(side*100).toFixed(1)}%（假设两图等比、未镜像）`;
    }
  }
  $('measure-text').textContent=points.map((p,i)=>['A','目标','B'][i]+' · '+p.name).join('  ')+(a?'\n':'')+text;
}
function measureClick(p){
  const v=state.view;
  let point={tileX:(p.x-v.x)/v.scale,tileY:state.map.height-(p.y-v.y)/v.scale,name:'手选位置'};
  const e=pick(p.x,p.y);
  let radius=10;
  for(const item of [...pins,...(e?[{...e._position,name:e._label}]:[])]){
    const q=project(item),distance=Math.hypot(q.x-p.x,q.y-p.y);
    if(distance<radius){point=item;radius=distance;}
  }
  if(!inMap(point)){toast('请点击地图范围内的位置');return;}
  const [a,,b]=measure;
  if(measure.length===2&&Math.hypot(point.tileX-a.tileX,point.tileY-a.tileY)<1){
    toast('请选离 A 至少一格的地标，间距越大越好');return;
  }
  setMeasure(b?[a,point,b]:[...measure,point]);
}
function drawMeasure(ctx){
  const points=measure.map(project);
  ctx.save();ctx.lineWidth=2;ctx.strokeStyle='#fff4ad';ctx.font='bold 14px system-ui';
  for(let i=1;i<points.length;i++){
    ctx.setLineDash(i===2?[6,5]:[]);
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);ctx.lineTo(points[i].x,points[i].y);ctx.stroke();
  }
  ctx.setLineDash([]);
  points.forEach(({x,y},i)=>{
    ctx.fillStyle=i===1?'#ffbc58':'#92ffdf';ctx.strokeStyle='#152323';ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(x,y,5,0,2*Math.PI);ctx.stroke();ctx.fill();
    const label=['A','目标','B'][i];ctx.strokeText(label,x+5,y-10);ctx.fillText(label,x+5,y-10);
  });
  ctx.restore();
}
$('measure-mode').onclick=()=>{pinMode(false);setMeasure(measure?null:[]);};
$('measure-reset').onclick=()=>setMeasure([]);
$('measure-close').onclick=()=>setMeasure(null);
function pinMode(active){
  if(active&&measure)setMeasure(null);
  pinButton.setAttribute('aria-pressed',String(active));
  canvas.style.cursor=active?'crosshair':'';
}
function resetPins(){
  scaleDialog.close();maxScale=60;calibrated=false;
  if(measure)setMeasure(null);
  pinMode(false);
  pinDialog.close();
  pins=[];pinKey=null;pinButton.disabled=true;
  state.drag=null;
}
function loadPins(){
  resetPins();
  const m=state.map,l=state.layer,s=m?.source||{};
  if(!m?.id||m.id!==l?.id||!state.archive?.id)return;
  const kind=layerKind(l);
  if(!['surface','home','underground'].includes(kind)||m.layer&&m.layer!==kind||
    typeof s.inDSTCave==='boolean'&&(kind==='underground')!==s.inDSTCave||
    ['deviceId','roomId','worldMapId','levelType'].some(k=>l[k]!=null&&s[k]!=null&&l[k]!==s[k]))return;
  const key='fullmapvision.pins.v1.'+JSON.stringify([state.archive.id,m.id,kind,s.deviceId,s.roomId,s.worldMapId,s.levelType,m.width,m.height]);
  try{
    pinRaw=localStorage.getItem(key);
    const items=pinRaw===null?[]:JSON.parse(pinRaw);
    if(!Array.isArray(items)||!items.every(p=>inMap(p)&&typeof p.name==='string'&&p.name.length<=32))throw Error();
    pins=items;pinKey=key;restoreScale();pinButton.disabled=false;
  }catch{toast('无法读取本地标记，原数据已保留');}
}
function inMap(p){
  return Number.isFinite(p?.tileX)&&Number.isFinite(p.tileY)&&p.tileX>=0&&p.tileX<=state.map.width&&p.tileY>=0&&p.tileY<=state.map.height;
}
function drawPins(ctx){
  ctx.save();ctx.font='bold 13px system-ui';ctx.textBaseline='middle';ctx.lineWidth=3;
  for(const pin of pins){
    const {x,y}=project(pin);
    ctx.strokeStyle='#302019';ctx.fillStyle='#ffbd55';
    ctx.beginPath();ctx.arc(x,y,6,0,2*Math.PI);ctx.stroke();ctx.fill();
    ctx.strokeText(pin.name,x+10,y);ctx.fillText(pin.name,x+10,y);
  }
  ctx.restore();
}
function clickPin(p){
  if(!pinKey)return false;
  const v=state.view,adding=pinButton.getAttribute('aria-pressed')==='true';
  let pin;
  if(adding){
    pin={tileX:(p.x-v.x)/v.scale,tileY:state.map.height-(p.y-v.y)/v.scale,name:''};
    if(!inMap(pin)){toast('请点击地图范围内的位置');return true;}
    pinMode(false);
  }else{
    let distance=11;
    for(const item of pins){
      const q=project(item),d=Math.hypot(q.x-p.x,q.y-p.y);
      if(d<distance){distance=d;pin=item;}
    }
    if(!pin)return false;
  }
  editingPin=pin;
  const {x,z}=getPosition(pin),native=state.map.coordinateSystem?.confidence==='native-conversion-validated';
  $('pin-location').textContent=`${layerLabel(layerKind(state.layer))} · X ${x.toFixed(2)} / Z ${z.toFixed(2)}（${native?'快照原点':'估算原点'}，朝向待核对）`;
  $('pin-name').value=pin.name||'标记 '+(pins.length+1);
  $('pin-delete').hidden=adding;
  $('pin-error').hidden=true;
  pinDialog.showModal();$('pin-name').select();
  return true;
}
function savePin(remove){
  const name=$('pin-name').value.trim();
  if(!pinKey||!editingPin||!pinDialog.open)return;
  try{
    if(!remove&&!name)throw Error('请输入标记名称');
    const next=pins.filter(p=>p!==editingPin);
    if(!remove)next.push({...editingPin,name});
    if(localStorage.getItem(pinKey)!==pinRaw)throw Error('标记已在其他窗口更改，请重新打开地图');
    const raw=JSON.stringify(next);
    localStorage.setItem(pinKey,raw);
    pinRaw=raw;pins=next;pinDialog.close();scheduleRender();
  }catch(e){$('pin-error').textContent=e.message||'本地保存失败';$('pin-error').hidden=false;}
}
pinButton.onclick=()=>{
  const active=pinButton.getAttribute('aria-pressed')!=='true';
  pinMode(active);if(active)toast('点击地图添加 · 点击已有标记编辑 · Esc 取消 · 仅本地');
};
$('pin-form').onsubmit=e=>{e.preventDefault();savePin(false);};
$('pin-delete').onclick=()=>savePin(true);
$('pin-cancel').onclick=()=>pinDialog.close();
function getPosition(e){const m=state.map,s=m.coordinateSystem||{},size=n(s.tileSize)||4,ox=Number.isFinite(s.originX)?s.originX:-m.width*size/2,oz=Number.isFinite(s.originZ)?s.originZ:-m.height*size/2,x=Number.isFinite(e.tileX)?e.tileX:(n(e.x)-ox)/size,y=Number.isFinite(e.tileY)?e.tileY:(n(e.z)-oz)/size;return{tileX:x,tileY:y,x:Number.isFinite(e.x)?e.x:ox+x*size,z:Number.isFinite(e.z)?e.z:oz+y*size};}
let entityNames={};
function prepareEntities(){
  for(let i=0;i<state.map.entities.length;i++){const e=state.map.entities[i],d=descriptor(e);e.id=e.id||'marker-'+i;e._descriptor=d;e._label=labelFor(e);if(e._label==='未识别物件'&&d.category==='boss')e._label='未识别首领';else if(e._label==='未识别物件'&&d.category==='creature')e._label='未识别生物';if(e._label.startsWith('未识别')&&keyFor(e)!=='unknown')e._label+=' · '+keyFor(e);const shield=shieldsApi?.infoFor?.(e.prefab||d.prefab);e._shield=shield?{key:shield.key,label:shield.label,badge:shield.badge,color:shield.color}:null;e._position=getPosition(e);e._category=categoryName(d.category);e._priority=rank(e);}
  state.types=groupsApi.build(state.map.entities,{describe:e=>({...e._descriptor,label:e._label}),source:observation});
  for(const t of state.types){
    // Apply names after grouping so identical edits never merge prefab selections.
    const prefab=t.prefabs[0];
    if(t.key.startsWith('prefab:')&&prefab!=='unknown'&&t.entities[0]._descriptor.label==='未识别物件'){
      t.editable=true;
      if(Object.hasOwn(entityNames,prefab)){
        t.label=entityNames[prefab];
        t.searchText+=' '+t.label.toLocaleLowerCase();
      }
      for(const e of t.entities){e._label=t.label;delete e._labelWidth;}
    }
    const alias=t.entities[0]._descriptor.alias;if(alias)t.searchText+=' '+alias;t.categoryId=t.category;t.categoryLabel=categoryName(t.category);t.category=t.categoryLabel;for(const e of t.entities){e._key=t.key;e._search=[e._label,e._category,...t.prefabs].join(' ').toLocaleLowerCase();}}
  applyPrefs();visibleCache=null;
}
function entityVisible(e){return state.selected.has(e._key)&&(state.source==='all'||observation(e)===state.source);}
function visibleEntities(){if(!state.map)return[];if(!visibleCache||visibleCache.map!==state.map||visibleCache.selected!==state.selected||visibleCache.source!==state.source){const entities=state.map.entities.filter(entityVisible).sort((a,b)=>rank(b)-rank(a)||a._label.localeCompare(b._label,'zh-CN'));visibleCache={map:state.map,selected:state.selected,source:state.source,entities};renderer.setEntities(entities);}return visibleCache.entities;}
function updateFilters(){markPresetChanges();applyPrefs();savePrefs();state.limit=60;if(state.point?.entity&&!entityVisible(state.point.entity)){state.point=null;}renderFilters();renderResults();renderMapInformation();scheduleRender();}
function renderFilters(){const box=$('category-chips');box.replaceChildren();const groups=new Map();for(const t of state.types){if(!groups.has(t.category))groups.set(t.category,[]);groups.get(t.category).push(t);}for(const[category,types]of groups){const chosen=types.filter(t=>state.selected.has(t.key)).length,b=node('button','category-chip');b.type='button';b.classList.toggle('active',chosen===types.length);b.classList.toggle('partial',chosen>0&&chosen<types.length);b.setAttribute('aria-pressed',String(chosen===types.length));b.append(document.createTextNode(category),node('span','',`${chosen}/${types.length}`));b.addEventListener('click',()=>{state.prefs.categories[category]=chosen<types.length;for(const t of types)groupsApi.clearOverride(state.prefs,t);updateFilters();});box.append(b);}const list=$('entity-filters');list.replaceChildren();const matchesType=t=>!state.query||`${t.searchText} ${t.category}`.toLocaleLowerCase().includes(state.query);const found=state.query?[...state.types.filter(t=>state.selected.has(t.key)&&!matchesType(t)),...state.types.filter(matchesType)]:state.types;if(!found.length)list.append(node('p','section-empty',state.map?'没有匹配的物件类型':'打开地图后可选择物件类型'));for(const t of found){const label=node('label','entity-filter'),input=document.createElement('input');input.type='checkbox';input.checked=state.selected.has(t.key);input.dataset.entityType=t.prefabs[0];input.dataset.groupKey=t.key;input.addEventListener('change',()=>{groupsApi.setEnabled(state.prefs,t,input.checked);updateFilters();});label.append(input);const url=iconUrl(t.iconName);if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';label.append(img);}label.title=t.label;label.append(node('span','entity-filter-name',t.label),node('span','entity-filter-count',num(t.count)));if(!t.editable){list.append(label);continue;}
    const row=node('div','entity-name-row'),edit=node('button','entity-name-edit',Object.hasOwn(entityNames,t.prefabs[0])?'编辑':'补名');
    edit.type='button';edit.setAttribute('aria-label','编辑物件名称 '+t.prefabs[0]);
    edit.addEventListener('click',()=>editEntityName(t.prefabs[0]));
    row.append(label,edit);list.append(row);
  }
  renderObservationFilters();
}
const nameDialog=$('entity-name-dialog'),nameInput=$('entity-name');
function editEntityName(prefab){
  $('entity-prefab').textContent=prefab;
  nameInput.value=Object.hasOwn(entityNames,prefab)?entityNames[prefab]:'';
  $('entity-name-reset').hidden=!nameInput.value;
  $('entity-name-error').hidden=true;
  nameDialog.showModal();nameInput.select();
}
$('entity-name-cancel').onclick=()=>nameDialog.close();
$('entity-name-reset').onclick=()=>saveEntityName(true);
$('entity-name-form').onsubmit=event=>{event.preventDefault();saveEntityName(false);};
async function saveEntityName(reset){
  const prefab=$('entity-prefab').textContent;
  const name=reset?'':nameInput.value.trim(),error=$('entity-name-error');
  if(!reset&&!name){error.textContent='请填写显示名称';error.hidden=false;return;}
  const buttons=nameDialog.querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  nameDialog.oncancel=e=>e.preventDefault();
  try{
    entityNames=await api('/api/entity-names',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prefab,name})});
    nameDialog.close();
    $('hover-tooltip').hidden=true;
    if(state.map){prepareEntities();renderFilters();renderResults();scheduleRender();}
    toast(reset?'已恢复默认名称':'已保存物件名称');
  }catch(e){error.textContent=e.message;error.hidden=false;}
  finally{buttons.forEach(b=>b.disabled=false);nameDialog.oncancel=null;}
};
function renderObservationFilters(){let box=$('observation-filters');if(!box){box=node('div','observation-filters');box.id='observation-filters';$('category-chips').before(box);}box.replaceChildren();for(const[key,label]of[['all','全部来源'],['current-scan','本次实采'],['cached-layout','缓存位置']]){const b=node('button',state.source===key?'active':'',label);b.type='button';b.setAttribute('aria-pressed',String(state.source===key));b.addEventListener('click',()=>{state.source=key;updateFilters();});box.append(b);}}
function rank(e){if(e._priority!==undefined)return e._priority;const k=keyFor(e),cat=descriptor(e).category||'';return/sculpture_(knighthead|bishophead|rooknose)/.test(k)?6:/sculpture_(knight|bishop|rook)/.test(k)?5:/boss|首领/.test(cat)?4:e.specialKind?3:observation(e)==='current-scan'?2:1;}
function renderResults(){if(state.point?.entity&&!entityVisible(state.point.entity)){state.point=null;$('hover-tooltip').hidden=true;}const list=$('entity-results');list.replaceChildren();const visible=visibleEntities();$('visible-entity-count').textContent=num(visible.length);$('visible-entity-count').title=state.map?`${num(visible.length)} / ${num(state.map.entities.length)} 个物件`:'没有打开地图';$('result-count').textContent=`${num(visible.length)} 个`;if(!visible.length){list.append(node('p','section-empty',state.map?'没有符合条件的物件，可勾选其他类型。':'打开地图后在这里查看所选物件。'));return;}for(const e of visible.slice(0,state.limit)){const b=node('button','entity-result');b.type='button';b.dataset.entityId=e.id;b.classList.toggle('active',state.point?.entity?.id===e.id);const url=iconUrl(descriptor(e).iconName||e.iconName||e.prefab);if(url){const img=document.createElement('img');img.src=url;img.alt='';img.loading='lazy';b.append(img);}const body=node('span','entity-result-body');const title=node('strong','',e._label);const shield=shieldBadge(e);if(shield)title.append(shield);body.append(title);b.append(body,node('span','origin',originLabel(e)));b.addEventListener('click',()=>focusEntity(e));list.append(b);}if(visible.length>state.limit){const more=node('button','more-results',`再显示 ${Math.min(60,visible.length-state.limit)} 项`);more.addEventListener('click',()=>{state.limit+=60;renderResults();});list.append(more);}}
function focusEntity(e){const p=e._position;state.view.scale=Math.min(maxScale,Math.max(state.view.fitScale*4,6));state.view.x=state.width/2-p.tileX*state.view.scale;state.view.y=state.height/2-(state.map.height-p.tileY)*state.view.scale;state.point={...p,entity:e};scheduleRender();renderResults();setInspector(false);}
function renderMapInformation(){if(!state.map)return;const m=state.map,s=m.source||{},layer=layerLabel(layerKind(state.layer||m));$('map-title').textContent=state.archive?.name||'本地存档';$('map-subtitle').textContent=`${layer} · ${time(m.capturedAt)} 保存 · 可离线查看`;$('map-dimensions').textContent=`${num(m.width)} × ${num(m.height)} 格`;$('map-caption-text').textContent=`${layer} · 本地快照 · 已选 ${num(state.selected.size)} 类物件`;const box=$('map-information');box.replaceChildren();for(const[k,v]of[['存档',state.archive?.name||'本地存档'],['世界类型',worldTypeLabel(s)],['难度',settingDifficultyLabel(s)],['图层',layer],['游戏版本',s.gameVersion||'未记录'],['地图尺寸',`${m.width} × ${m.height} 格`],['物件数据',`${num(m.entities.length)} 项`],['存档标识',s.roomId||'未记录'],['世界标识',s.complexMapId||'未记录'],['地形采集',time(m.capturedAt)],['物件采集',time(m.entityScope?.capturedAt||m.capturedAt)],['采集方式',s.type==='runtime-snapshot'?'游戏内存只读采集':'导入的本地快照'],['采集设备',s.deviceName||s.deviceId||'本地快照'],['本机名称',state.archive?.name||'本地存档'],['游戏内名称',state.archive?.gameName||'未记录'],['此存档图层',`${state.archive?.layers?.length||0} 层 · ${num(state.archive?.entityCount||0)} 个物件`],['最近采集',time(state.archive?.capturedAt||m.capturedAt)],['导出格式','JSON 包 · 含存档信息的 PNG']]){const row=node('div');row.append(node('dt','',k),node('dd','',v));box.append(row);}}

function assetUrl(value){return typeof value==='string'&&value.startsWith('/game-assets/')&&!value.includes('..')?value:null;}
function iconUrl(key){const icons=state.art?.icons;if(!icons)return null;if(icons[key])return assetUrl(icons[key].url);const aliases={antlion_spawner:'antlion',dragonfly_spawner:'roguelike_boss',crabking_spawner:'crabking',moose_nesting_ground:'moose_easy',moose_nesting_ground_sandbox:'moose_easy',moose:'moose_easy',moose1:'moose_easy',moose2:'moose_easy',beequeen:'beequeen_easy',deerclops:'deerclops_easy'};return assetUrl(icons[aliases[key]]?.url);}
function imageFor(url){if(!url)return null;if(!state.images.has(url)){const img=new Image();state.images.set(url,img);img.onload=()=>renderer.assetLoaded(url.includes('/terrains/'));img.onerror=()=>{state.images.set(url,null);scheduleRender();};img.src=url;}const img=state.images.get(url);return img?.complete&&img.naturalWidth?img:null;}
async function loadArt(){try{state.art=await api('/game-assets/manifest.json');$('art-status').textContent='已加载游戏原生地形与物件图标';if(state.map){buildTerrain();renderFilters();renderResults();scheduleRender();}}catch{$('art-status').textContent='原生素材暂不可用，使用地形配色显示';}}
function ground(code){const key=String(code);if(groundCache.has(key))return groundCache.get(key);const p=state.map?.palette?.[code]||{},native=state.art?.terrains?.[p.name],g={...p,label:catalog.groundLabel?.(p.name||code)||(/[\u3400-\u9fff]/.test(p.label||'')?p.label:'未识别地形'),color:p.color||'#24383d',textureUrl:assetUrl(native?.url),tileSpan:native?.tileSpan};groundCache.set(key,g);return g;}
function buildTerrain(){
  groundCache=new Map();const m=state.map,c=document.createElement('canvas');c.width=m.width;c.height=m.height;const ctx=c.getContext('2d'),pixels=ctx.createImageData(m.width,m.height),colors=new Map();
  for(const code of new Set(m.tiles)){const color=ground(code).color,hex=/^#[0-9a-f]{6}$/i.test(color)?color:'#24383d';colors.set(code,[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]);}
  for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++){const rgb=colors.get(m.tiles[y*m.width+x]),at=((m.height-1-y)*m.width+x)*4;pixels.data[at]=rgb[0];pixels.data[at+1]=rgb[1];pixels.data[at+2]=rgb[2];pixels.data[at+3]=255;}ctx.putImageData(pixels,0,0);state.terrain=c;findRegions();renderer.setScene({map:m,terrain:c,regions:state.regions,grounds:groundCache});visibleCache=null;visibleEntities();for(const g of groundCache.values())imageFor(g.textureUrl);
}
function findRegions(){const m=state.map,visited=new Uint8Array(m.tiles.length),out=[],queue=new Int32Array(m.tiles.length);for(let start=0;start<m.tiles.length;start++){if(visited[start])continue;const code=m.tiles[start];let head=0,tail=1,sx=0,sy=0;queue[0]=start;visited[start]=1;while(head<tail){const at=queue[head++],x=at%m.width,y=Math.floor(at/m.width);sx+=x+.5;sy+=y+.5;for(const next of [x?at-1:-1,x<m.width-1?at+1:-1,y?at-m.width:-1,y<m.height-1?at+m.width:-1])if(next>=0&&!visited[next]&&m.tiles[next]===code){visited[next]=1;queue[tail++]=next;}}if(tail>=50&&!/IMPASSABLE|OCEAN|INVALID|ABYSS/.test(ground(code).name||''))out.push({x:sx/tail,y:m.height-sy/tail,size:tail,label:ground(code).label});}state.regions=out.sort((a,b)=>b.size-a.size).slice(0,80);}
function renderLegend(){const box=$('terrain-legend');box.replaceChildren();if(!state.map)return;const counts=new Map();for(const t of state.map.tiles)counts.set(t,(counts.get(t)||0)+1);for(const[code,count]of [...counts].sort((a,b)=>b[1]-a[1])){const p=ground(code),row=node('div'),swatch=node('span','terrain-swatch');swatch.style.background=p.color;row.append(swatch,node('span','',p.label),node('small','',num(count)));box.append(row);}}

function fitMap(){if(!state.map)return;const m=state.map,scale=Math.max(.05,Math.min((state.width-70)/m.width,(state.height-(state.width<=700?260:148))/m.height));state.view={x:(state.width-m.width*scale)/2,y:(state.height-m.height*scale)/2,scale,fitScale:scale};scheduleRender();}
function resize(){const rect=stage.getBoundingClientRect(),wasFit=Math.abs(state.view.scale-state.view.fitScale)<.01;state.width=rect.width;state.height=rect.height;state.dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(rect.width*state.dpr);canvas.height=Math.round(rect.height*state.dpr);if(wasFit)fitMap();scheduleRender();}
function scheduleRender(){if(!state.frame)state.frame=requestAnimationFrame(()=>{state.frame=0;draw();});}
function project(p){return{x:state.view.x+p.tileX*state.view.scale,y:state.view.y+(state.map.height-p.tileY)*state.view.scale};}
function draw(){const ctx=context;ctx.setTransform(state.dpr,0,0,state.dpr,0,0);ctx.clearRect(0,0,state.width,state.height);if(!state.map||!state.terrain)return;visibleEntities();renderer.render(ctx,{...state.view,width:state.width,height:state.height},{layers:state.layers});drawPins(ctx);if(measure)drawMeasure(ctx);if(state.point){const p=project(state.point);ctx.strokeStyle='#fff0bd';ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,20,0,Math.PI*2);ctx.moveTo(p.x-28,p.y);ctx.lineTo(p.x-21,p.y);ctx.moveTo(p.x+21,p.y);ctx.lineTo(p.x+28,p.y);ctx.stroke();}const zoom=Math.round(state.view.scale/state.view.fitScale*100)+'%'+(calibrated&&state.view.scale===maxScale?' · 已校准上限':'');if($('zoom-value').textContent!==zoom)$('zoom-value').textContent=zoom;}



function zoom(factor,x=state.width/2,y=state.height/2){if(!state.map)return;renderer.settle();const v=state.view,next=Math.max(v.fitScale*.45,Math.min(maxScale,v.scale*factor)),ratio=next/v.scale;v.x=x-(x-v.x)*ratio;v.y=y-(y-v.y)*ratio;v.scale=next;scheduleRender();}
function pick(x,y){return renderer.pick(x,y,{...state.view,width:state.width,height:state.height});}
function pointerPosition(event){const rect=canvas.getBoundingClientRect();return{x:event.clientX-rect.left,y:event.clientY-rect.top};}
function updateHover(event){if(!state.map)return;const p=pointerPosition(event),e=pick(p.x,p.y);const tooltip=$('hover-tooltip');if(!e){tooltip.hidden=true;return;}const title=node('strong','',e._label);const sb=shieldBadge(e);if(sb)title.append(sb);tooltip.replaceChildren(title,node('div','',originLabel(e)));
  if(e._descriptor.fixedRole&&e._descriptor.prefab.startsWith('toadstool')){
    const {x,z}=e._position;
    tooltip.append(node('div','',`X ${x.toFixed(2)} · Z ${z.toFixed(2)}`));
    if(isSpawn(e))tooltip.append(node('div','','仅标记坑位，无法确认实体是否在此。'));
  }
  tooltip.style.left=`${Math.min(state.width-220,Math.max(8,p.x+18))}px`;tooltip.style.top=`${Math.max(8,p.y-65)}px`;tooltip.hidden=false;}
function showPanel(id){
  for(const [panel,button] of [['library-panel','library-toggle'],['inspector','inspector-toggle']]){
    $(panel).classList.toggle('open',panel===id);
    $(button).setAttribute('aria-expanded',String(panel===id));
  }
  $('sidebar-backdrop').hidden=!id;
}
function openLibrary(open){if(open||$('library-panel').classList.contains('open'))showPanel(open?'library-panel':null);}
function setInspector(open){if(open||$('inspector').classList.contains('open'))showPanel(open?'inspector':null);}
const presetKey='fullmapvision.presets.v1',presetList=$('preset-list');
function readPresets(items){
  if(!Array.isArray(items))throw Error('请选择筛选方案 JSON 文件');
  const names=new Set();
  return items.map(item=>{
    const {name,source,selection}=item||{};
    if(typeof name!=='string'||!name.trim()||name!==name.trim()||name.length>32||names.has(name)||
       !['all','current-scan','cached-layout'].includes(source)||!['all','none','default'].includes(selection?.mode))
      throw Error('方案名称重复或格式无效');
    names.add(name);
    for(const field of ['types','categories']){
      const rules=selection[field];
      if(!rules||typeof rules!=='object'||Array.isArray(rules)||Object.keys(rules).length>4096||
        Object.entries(rules).some(([k,v])=>!k||k==='__proto__'||k.length>=(field==='types'?1024:100)||typeof v!=='boolean'))
        throw Error('筛选条件格式无效');
    }
    return {name,source,selection:prefs(selection)};
  });
}
let presets=[],presetRaw;
function showPresets(name=''){
  presetList.replaceChildren(new Option('选择筛选方案',''),...presets.map(p=>new Option(p.name,p.name)));
  presetList.value=name;
  for(const id of ['apply','update','rename','delete'])$('preset-'+id).disabled=!name;
  $('preset-export').disabled=!presets.length;
}
function markPresetChanges(){
  const p=presets.find(item=>item.name===presetList.value);
  if(!p)return;
  const changed=p.source!==state.source||JSON.stringify(p.selection)!==JSON.stringify(state.prefs);
  presetList.selectedOptions[0].textContent=p.name+(changed?'（已调整）':'');
}
function storePresets(items,name){
  try{
    const next=readPresets(items),raw=JSON.stringify(next);
    if(localStorage.getItem(presetKey)!==presetRaw)throw Error('方案已在其他窗口更改，请刷新页面');
    localStorage.setItem(presetKey,raw);
    presets=next;presetRaw=raw;showPresets(name);markPresetChanges();
  }catch(e){toast('保存失败：'+e.message);}
}
try{presetRaw=localStorage.getItem(presetKey);presets=readPresets(JSON.parse(presetRaw??'[]'));}
catch{presetRaw=undefined;toast('无法读取本地方案，已保留原数据');}
showPresets();
function applyPreset(){
  const name=presetList.value,p=presets.find(item=>item.name===name);
  showPresets(name);
  if(!p)return;
  state.prefs=prefs(p.selection);state.source=p.source;
  state.query='';$('entity-search').value='';
  updateFilters();
}
presetList.onchange=applyPreset;
$('preset-apply').onclick=applyPreset;
$('preset-manage').onclick=()=>{
  const box=$('preset-actions');box.hidden=!box.hidden;
  $('preset-manage').setAttribute('aria-expanded',String(!box.hidden));
};
$('preset-save').onclick=()=>{
  const name=prompt('为当前物件选择和来源条件命名（最多 32 字）')?.trim();
  if(!name)return;
  storePresets([...presets,{name,source:state.source,selection:state.prefs}],name);
};
$('preset-update').onclick=()=>{
  const name=presetList.value;
  if(name&&confirm('用当前筛选条件覆盖「'+name+'」？'))
    storePresets(presets.map(p=>p.name===name?{name,source:state.source,selection:state.prefs}:p),name);
};
$('preset-rename').onclick=()=>{
  const old=presetList.value,name=prompt('修改方案名称',old)?.trim();
  if(name)storePresets(presets.map(p=>p.name===old?{...p,name}:p),name);
};
$('preset-delete').onclick=()=>{
  const name=presetList.value;
  if(name&&confirm('删除方案「'+name+'」？当前勾选会保留。'))storePresets(presets.filter(p=>p.name!==name),'');
};
$('preset-export').onclick=()=>downloadJson(new Blob([JSON.stringify(presets,null,2)],{type:'application/json'}),'地图筛选方案');
$('preset-import').onclick=()=>$('preset-file').click();
$('preset-file').onchange=async event=>{
  const file=event.target.files[0];event.target.value='';
  if(!file)return;
  try{
    if(file.size>5*1024*1024)throw Error('文件超过 5 MB');
    const items=readPresets(JSON.parse(await file.text()));
    const added=items.filter(p=>!presets.some(old=>old.name===p.name));
    if(!added.length)return toast('没有新方案，同名方案已跳过');
    const count=presets.length;
    storePresets([...presets,...added],presetList.value);
    if(presets.length>count)toast('已导入 '+added.length+' 个方案，跳过 '+(items.length-added.length)+' 个同名方案');
  }catch(e){toast('导入失败：'+e.message);}
};
function resetSelection(mode){state.prefs=prefs({mode});updateFilters();}
$('export-png').addEventListener('click',()=>exportMap());
async function waitForImages(urls){await Promise.all([...new Set(urls.filter(Boolean))].map(async url=>{imageFor(url);const img=state.images.get(url);if(!img||img.complete)return;await new Promise(resolve=>{const timer=setTimeout(resolve,10000),done=()=>{clearTimeout(timer);resolve();};img.addEventListener('load',done,{once:true});img.addEventListener('error',done,{once:true});});}));}
function downloadJson(blob,name){
    const url=URL.createObjectURL(blob),anchor=document.createElement('a');anchor.href=url;anchor.download=name+'.json';anchor.hidden=true;document.body.append(anchor);
    try{anchor.click();}finally{anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
}
async function exportArchiveJson(archive){
  try{
    const response=await fetch(`/api/archives/${encodeURIComponent(archive.id)}/export`,{headers:{Accept:'application/json'}});
    let data;try{data=await response.json();}catch{throw Error('本地服务返回异常，请重新启动地图工具。');}
    if(!response.ok)throw Error(data.message||'导出失败，请稍后重试。');
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
    const name=(archive.name||'存档').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_').replace(/[. ]+$/g,'').slice(0,80)||'存档';
    downloadJson(blob,name);
    toast('已导出可在手机版导入的存档 JSON');state.menu=null;renderArchives();
  }catch(e){toast(errorText(e));}
}
function exportInfoLines(){
  if(!state.map)return[];
  const m=state.map,s=m.source||{};
  return [
    `世界类型：${worldTypeLabel(s)} · 难度：${settingDifficultyLabel(s)} · 图层：${layerLabel(layerKind(state.layer||m))}`,
    `存档标识：${s.roomId||'未记录'} · 世界标识：${s.complexMapId||'未记录'} · 游戏版本：${s.gameVersion||'未记录'}`,
    `地图：${num(m.width)} × ${num(m.height)} 格 · 物件：${num(m.entities?.length||0)} 项 · 采集：${time(m.entityScope?.capturedAt||m.capturedAt)}`,
  ];
}
async function exportMap(archive=state.archive){
  if(exportBusy||!archive)return;exportBusy=true;$('export-png').disabled=true;$('export-png').querySelector('span').textContent='导出中';
  try{
    if(archive.id!==state.archive?.id)await openArchive(archive);
    if(!state.map)throw Error('请先打开需要导出的地图。');
    const bundleResponse=await fetch(`/api/archives/${encodeURIComponent(state.archive.id)}/export`,{headers:{Accept:'application/json'}});
    let bundle;try{bundle=await bundleResponse.json();}catch{throw Error('无法读取存档 JSON，PNG 未导出。');}
    if(!bundleResponse.ok||!bundle||bundle.format!=='fullmapvision-archive'||!Array.isArray(bundle.maps)||!bundle.maps.length)throw Error(bundle?.message||'无法读取存档 JSON，PNG 未导出。');
    const scene=renderer.getScene(),entities=[...visibleEntities()],types=state.types.filter(t=>state.selected.has(t.key)).map(t=>({key:t.key,label:t.label,category:t.category,iconName:t.iconName,prefabs:[...t.prefabs]}));
    const snapshot={map:state.map,archiveName:state.archive.name,layerName:layerLabel(layerKind(state.layer||state.map)),selectedTypes:types,visibleEntities:entities,sourceLabel:state.source==='current-scan'?'本次实采':state.source==='cached-layout'?'缓存位置':'全部来源',infoLines:exportInfoLines(),capturedAt:state.map.entityScope?.capturedAt||state.map.capturedAt,layers:{...state.layers}};
    await waitForImages([...scene.grounds.values()].map(g=>g.textureUrl).concat(entities.map(e=>iconUrl(e._descriptor.iconName||e.prefab))));
    const result=await window.MapPngExport.create(snapshot,{metadataJson:JSON.stringify(bundle),iconFor:key=>imageFor(iconUrl(key)),renderMap:(ctx,rect,data)=>{ctx.save();ctx.translate(rect.x,rect.y);ctx.fillStyle='#19332c';ctx.fillRect(0,0,rect.width,rect.height);renderer.render(ctx,{x:0,y:0,width:rect.width,height:rect.height,scale:rect.scale},{scene,layers:data.layers,entities:data.visibleEntities,exporting:true});ctx.restore();}});
    window.MapPngExport.download(result);toast('已导出带当前图例和存档 JSON 的完整地图 PNG');state.menu=null;renderArchives();
  }catch(e){toast(errorText(e));}finally{exportBusy=false;$('export-png').disabled=!state.map;$('export-png').querySelector('span').textContent='导出';}
}
  function tipSvg(body) {
    return `<svg viewBox="0 0 320 148" xmlns="http://www.w3.org/2000/svg" role="presentation">${body}</svg>`;
  }
  function helpArtRead() {
    return tipSvg(`
      <defs><linearGradient id="tipRead" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0c978a"/><stop offset="1" stop-color="#2d7fc5"/></linearGradient></defs>
      <rect x="22" y="10" width="100" height="128" rx="22" fill="#fff" stroke="#cbdfea" stroke-width="2"/>
      <rect x="52" y="20" width="40" height="6" rx="3" fill="#e5eef6"/>
      <rect x="32" y="38" width="80" height="29" rx="10" fill="url(#tipRead)"/>
      <text x="72" y="57" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">一键读取</text>
      <rect x="32" y="77" width="80" height="46" rx="10" fill="#e8f4f2"/>
      <path d="M36 101 51 90l13 8 15-12 17 12v14H36Z" fill="#8bcbbb"/>
      <circle cx="88" cy="89" r="7" fill="#fff" stroke="#1b988c" stroke-width="3"/>
      <path d="M136 66h34m-10-10 10 10-10 10" fill="none" stroke="#1e9e91" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="188" y="27" width="108" height="94" rx="18" fill="#fff" stroke="#cbdfea" stroke-width="2"/>
      <rect x="200" y="38" width="84" height="24" rx="8" fill="#eef5fb"/>
      <text x="242" y="54" text-anchor="middle" font-size="11" font-weight="600" fill="#315878">JSON / PNG</text>
      <rect x="200" y="72" width="58" height="7" rx="3.5" fill="#d9e7f3"/>
      <rect x="200" y="86" width="75" height="7" rx="3.5" fill="#e8f0f8"/>
      <rect x="200" y="100" width="48" height="7" rx="3.5" fill="#e8f0f8"/>
      <circle cx="289" cy="28" r="15" fill="#17a491"/>
      <path d="M282 28h14m-5-5 5 5-5 5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    `);
  }
  function helpArtMap() {
    return tipSvg(`
      <rect x="18" y="10" width="204" height="128" rx="22" fill="#e9f4fb" stroke="#c6dbeb" stroke-width="2"/>
      <rect x="37" y="30" width="52" height="38" rx="9" fill="#d9efe7"/>
      <rect x="96" y="30" width="60" height="38" rx="9" fill="#cbe5f8"/>
      <rect x="163" y="30" width="40" height="38" rx="9" fill="#e7e1fb"/>
      <rect x="37" y="76" width="52" height="41" rx="9" fill="#e7e1fb"/>
      <rect x="96" y="76" width="60" height="41" rx="9" fill="#d9efe7"/>
      <rect x="163" y="76" width="40" height="41" rx="9" fill="#cbe5f8"/>
      <circle cx="126" cy="68" r="15" fill="#fff" stroke="#1da192" stroke-width="3"/>
      <path d="M126 59v18m-9-9h18" stroke="#1da192" stroke-width="3" stroke-linecap="round"/>
      <circle cx="257" cy="53" r="25" fill="#fff" stroke="#c5d9e9" stroke-width="2"/>
      <text x="257" y="62" text-anchor="middle" font-size="27" font-weight="700" fill="#2479ba">＋</text>
      <circle cx="284" cy="97" r="18" fill="#fff" stroke="#c5d9e9" stroke-width="2"/>
      <text x="284" y="105" text-anchor="middle" font-size="23" font-weight="700" fill="#2479ba">−</text>
      <rect x="222" y="122" width="80" height="21" rx="10.5" fill="#0f7d74"/>
      <text x="262" y="137" text-anchor="middle" font-size="10" font-weight="600" fill="#fff">拖动 · 捏合</text>
    `);
  }
  function helpArtFilter() {
    const check = x => `<rect x="${x}" y="58" width="13" height="13" rx="4" fill="#17988c"/><path d="m${x + 3.2} 64.5 2.8 2.8 4.6-5.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
    return tipSvg(`
      <rect x="16" y="8" width="288" height="34" rx="17" fill="#fff" stroke="#c5daea" stroke-width="2"/>
      <circle cx="38" cy="25" r="7" fill="none" stroke="#2782ad" stroke-width="2.5"/>
      <path d="m43 30 6 6" stroke="#2782ad" stroke-width="2.5" stroke-linecap="round"/>
      <text x="57" y="30" font-size="13" font-weight="600" fill="#1e354d">樱花树</text>
      <rect x="16" y="51" width="288" height="27" rx="10" fill="#e1f4ef" stroke="#b9e0d5" stroke-width="1.5"/>
      ${check(28)}
      <text x="50" y="70" font-size="12" font-weight="600" fill="#1a3b37">樱花树 · 资源</text>
      <rect x="16" y="82" width="288" height="27" rx="10" fill="#e1f4ef" stroke="#b9e0d5" stroke-width="1.5"/>
      ${check(28).replace('y="58"', 'y="89"').replace('64.5', '95.5').replace(' 2.8 2.8', '2.8 2.8')}
      <text x="50" y="101" font-size="12" font-weight="600" fill="#1a3b37">樱花树 · 特殊地标</text>
      <rect x="16" y="113" width="288" height="27" rx="10" fill="#fff" stroke="#d6e6f1" stroke-width="1.5"/>
      <rect x="28" y="120" width="13" height="13" rx="4" fill="none" stroke="#96b2c6" stroke-width="1.8"/>
      <text x="50" y="132" font-size="12" fill="#446380">樱花地面</text>
    `);
  }
  function helpArtExport() {
    return tipSvg(`
      <rect x="30" y="9" width="184" height="130" rx="20" fill="#fff" stroke="#c8dfec" stroke-width="2"/>
      <rect x="43" y="22" width="158" height="55" rx="12" fill="#d9efe7"/>
      <rect x="43" y="22" width="80" height="27" rx="10" fill="#cbe5f8"/>
      <rect x="124" y="65" width="77" height="12" rx="6" fill="#dff1e8"/>
      <rect x="43" y="88" width="110" height="8" rx="4" fill="#dce9f5"/>
      <rect x="43" y="102" width="76" height="8" rx="4" fill="#e9f1f8"/>
      <rect x="43" y="116" width="92" height="8" rx="4" fill="#e9f1f8"/>
      <rect x="145" y="99" width="56" height="29" rx="10" fill="#0e8b80"/>
      <text x="173" y="118" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">PNG</text>
      <circle cx="270" cy="65" r="31" fill="#fff" stroke="#c5d9e9" stroke-width="2"/>
      <path d="M270 48v27m-10-9 10 10 10-10M258 83h24" fill="none" stroke="#1e8f87" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="281" cy="109" r="16" fill="#17a491"/>
      <path d="m274 109 5 5 9-10" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    `);
  }
  function helpArtOrder() {
    return tipSvg(`
      <rect x="20" y="13" width="280" height="34" rx="14" fill="#e3f4ef" stroke="#b7dfd3" stroke-width="1.5"/>
      <g fill="#6b9d95"><circle cx="42" cy="23" r="2.4"/><circle cx="49" cy="23" r="2.4"/><circle cx="42" cy="30" r="2.4"/><circle cx="49" cy="30" r="2.4"/><circle cx="42" cy="37" r="2.4"/><circle cx="49" cy="37" r="2.4"/></g>
      <text x="67" y="36" font-size="13" font-weight="600" fill="#17384a">我的地图</text>
      <rect x="228" y="23" width="52" height="16" rx="8" fill="#cdebe2"/>
      <text x="254" y="35" text-anchor="middle" font-size="10" font-weight="600" fill="#177b72">2 层</text>
      <rect x="20" y="59" width="280" height="34" rx="14" fill="#fff" stroke="#d5e5f0" stroke-width="1.5"/>
      <g fill="#88a7b8"><circle cx="42" cy="69" r="2.4"/><circle cx="49" cy="69" r="2.4"/><circle cx="42" cy="76" r="2.4"/><circle cx="49" cy="76" r="2.4"/><circle cx="42" cy="83" r="2.4"/><circle cx="49" cy="83" r="2.4"/></g>
      <text x="67" y="82" font-size="13" font-weight="600" fill="#24475e">沙盒世界</text>
      <rect x="228" y="68" width="52" height="16" rx="8" fill="#e8f1f9"/>
      <text x="254" y="80" text-anchor="middle" font-size="10" font-weight="600" fill="#537893">1 层</text>
      <rect x="20" y="105" width="280" height="34" rx="14" fill="#fff" stroke="#d5e5f0" stroke-width="1.5"/>
      <g fill="#88a7b8"><circle cx="42" cy="115" r="2.4"/><circle cx="49" cy="115" r="2.4"/><circle cx="42" cy="122" r="2.4"/><circle cx="49" cy="122" r="2.4"/><circle cx="42" cy="129" r="2.4"/><circle cx="49" cy="129" r="2.4"/></g>
      <text x="67" y="128" font-size="13" font-weight="600" fill="#24475e">家园</text>
      <path d="M285 24v39M280 31l5-7 5 7M279 105l5 7 5-7" fill="none" stroke="#1a9c8e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    `);
  }
  const HELP_TIPS = {
    read: { eyebrow: '扫描 · 导入', title: '把当前世界放进工作台', art: helpArtRead(), copy: '<p>在游戏里进入目标世界并等它加载完，回到电脑版点右上角的 <strong>扫描并显示</strong>。</p><ul><li>扫描需要 MuMu 已开启 Root；也可以点左侧「导入存档」选择 JSON / PNG。</li><li>扫描时不要退出游戏或切换世界。</li></ul>' },
    order: { eyebrow: '本地存档 · 编辑', title: '像歌单一样整理存档', art: helpArtOrder(), copy: '<p>点左侧「编辑」后，拖动每条存档左侧的 <strong>⋮⋮</strong> 手柄就能调整顺序。</p><ul><li>顺序保存在本机，也支持用方向键移动。</li><li>存档「⋯」菜单可重命名、导出 JSON/PNG 或删除本地副本。</li></ul>' },
    map: { eyebrow: '地图操作', title: '移动、缩放与点选', art: helpArtMap(), copy: '<p>在地图上按住鼠标左键拖动，滚轮缩放；地图右下角的 <strong>＋ / − / ⛶</strong> 也能缩放和回到全图。</p><ul><li>鼠标悬停查看物件名称。</li><li>上方页签切换主世界 / 地下；右侧「存档信息、地图显示与说明」查看详情。</li></ul>' },
    filter: { eyebrow: '筛选 · 类型搜索', title: '只显示你关心的物件', art: helpArtFilter(), copy: '<p>在右侧搜索框输入名称，例如「樱花树」。<strong>搜索只查找类型，不会隐藏地图上已选的其他标记</strong>；可以直接继续勾选，搜索词留着也没关系。</p><ul><li>勾选复选框显示该类型；类目标签可整类开关。</li><li>「来源」区分本次实采与缓存位置；下方结果可点击定位。</li></ul>' },
    export: { eyebrow: '图层 · 导出', title: '导出一张带信息的地图 PNG', art: helpArtExport(), copy: '<p>点右上角「导出 PNG」导出当前图层的完整地图。</p><ul><li>PNG 带存档信息、元素盾、中文图例，并内嵌完整存档 JSON，可再次导入。</li><li>右侧「存档信息、地图显示与说明」可开关地形纹理、物件名称、地形名、道路和网格。</li></ul>' },
  };
  let helpTipTrigger=null;
  function positionHelpTip(anchor){
    const layer=$('help-tip-layer'),card=$('help-tip-card');if(!layer||layer.hidden)return;
    const rect=card.getBoundingClientRect(),margin=12,gap=10,at=anchor?.getBoundingClientRect();let left,top;
    if(at&&at.width){left=at.left+at.width/2-rect.width/2;top=at.bottom+gap;if(top+rect.height>window.innerHeight-margin)top=at.top-gap-rect.height;}
    else{left=(window.innerWidth-rect.width)/2;top=(window.innerHeight-rect.height)/2;}
    left=Math.min(Math.max(margin,left),window.innerWidth-rect.width-margin);top=Math.min(Math.max(margin,top),window.innerHeight-rect.height-margin);
    card.style.left=`${Math.round(left)}px`;card.style.top=`${Math.round(top)}px`;
  }
  function openHelpTip(key,trigger){
    const tip=HELP_TIPS[key];if(!tip)return;helpTipTrigger=trigger||null;
    $('help-tip-eyebrow').textContent=tip.eyebrow;$('help-tip-title').textContent=tip.title;$('help-tip-copy').innerHTML=tip.copy;$('help-tip-art').innerHTML=tip.art;
    $('help-tip-layer').hidden=false;positionHelpTip(trigger);$('help-tip-close').focus({preventScroll:true});
  }
  function closeHelpTip(restoreFocus=true){const layer=$('help-tip-layer');if(!layer||layer.hidden)return false;layer.hidden=true;const trigger=helpTipTrigger;helpTipTrigger=null;if(restoreFocus)trigger?.focus?.({preventScroll:true});return true;}
  function openHelpDialog(){const dialog=$('help-dialog');if(dialog&&!dialog.open)dialog.showModal();}
  document.querySelectorAll('[data-help]').forEach(button=>button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();openHelpTip(button.dataset.help,button);}));
  $('open-help').addEventListener('click',openHelpDialog);
  $('help-dialog-close').addEventListener('click',()=>$('help-dialog').close());
  $('help-dialog').addEventListener('click',event=>{if(event.target===$('help-dialog'))$('help-dialog').close();});
  $('help-tip-close').addEventListener('click',()=>closeHelpTip());
  $('help-tip-done').addEventListener('click',()=>closeHelpTip());
  $('help-tip-layer').addEventListener('click',event=>{if(event.target===$('help-tip-layer'))closeHelpTip();});
  $('help-tip-more').addEventListener('click',()=>{closeHelpTip(false);openHelpDialog();});
  $('help-try-cherry').addEventListener('click',()=>{$('help-dialog').close();state.query='樱花树';$('entity-search').value='樱花树';state.limit=60;renderFilters();setInspector(true);setTimeout(()=>$('entity-search').scrollIntoView({block:'center',behavior:'smooth'}),30);});
  window.addEventListener('resize',()=>{if(!$('help-tip-layer').hidden)positionHelpTip(helpTipTrigger);});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&closeHelpTip(false)){event.stopImmediatePropagation();event.preventDefault();}},true);
  async function importTextFromFile(file){
    const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
    const isPng=head.length>=8&&head[0]===0x89&&head[1]===0x50&&head[2]===0x4e&&head[3]===0x47&&head[4]===0x0d&&head[5]===0x0a&&head[6]===0x1a&&head[7]===0x0a;
    if(!isPng)return file.text();
    const embedded=window.MapPngExport?.readJson?.(new Uint8Array(await file.arrayBuffer()));
    if(!embedded)throw Error('该 PNG 中没有荒野图志存档数据。请使用本工具导出的原始 PNG（不要经聊天软件二次压缩）。');
    return embedded;
  }
  async function importArchiveFiles(fileList){
    const files=[...fileList];if(!files.length)return;
    let imported=0,lastId=null;const errors=[];
    for(const file of files){
      try{
        if(file.size>80*1024*1024)throw Error('文件超过 80 MB 限制');
        const text=await importTextFromFile(file);let bundle;
        try{bundle=JSON.parse(text);}catch{throw Error('文件不是有效的 JSON');}
        if(bundle?.kind==='snapshot')bundle={format:'fullmapvision-archive',version:1,archive:null,maps:[bundle]};
        if(!bundle||bundle.format!=='fullmapvision-archive')throw Error('不是荒野图志导出的存档文件');
        const result=await api('/api/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(bundle),timeout:120000});
        imported++;lastId=result.archive?.id||null;
      }catch(error){errors.push(`${file.name||'文件'}：${errorText(error)}`);}
    }
    $('archive-import-file').value='';
    if(imported){
      await refreshArchives();
      toast(errors.length?`已导入 ${imported} 个文件；部分失败：${errors.join('；')}`:`已导入 ${imported} 个文件`);
      const target=state.archives.find(archive=>archive.id===lastId)||state.archives[0];
      if(target)await openArchive(target);
    }else if(errors.length)toast('导入失败：'+errors.join('；'));
  }
  $('archive-import').addEventListener('click',()=>$('archive-import-file').click());
  $('archive-import-file').addEventListener('change',event=>importArchiveFiles(event.target.files));
  $('archive-edit').addEventListener('click',()=>{if(!state.archives.length)return;state.archiveEditing=!state.archiveEditing;state.menu=null;renderArchives();toast(state.archiveEditing?'拖动左侧手柄调整存档顺序':'存档顺序已保存');});
$('scan-world').addEventListener('click',scanWorld);$('empty-scan').addEventListener('click',scanWorld);
$('refresh-archives').addEventListener('click',async event=>{
  const button=event.currentTarget;
  button.disabled=true;
  button.textContent='刷新中…';
  try{
    const archives=await refreshArchives();
    toast(`列表已刷新，共 ${archives.length} 份存档`);
  }catch(e){toast(errorText(e));}
  finally{button.disabled=false;button.textContent='刷新列表';}
});
$('archive-search').addEventListener('input',e=>{state.archiveQuery=e.target.value;renderArchives();});
$('entity-search').addEventListener('input',e=>{state.query=e.target.value.trim().toLocaleLowerCase();state.limit=60;renderFilters();});
$('default-types').addEventListener('click',()=>resetSelection('default'));$('select-all-types').addEventListener('click',()=>resetSelection('all'));$('clear-all-types').addEventListener('click',()=>resetSelection('none'));
$('library-toggle').addEventListener('click',()=>openLibrary(!$('library-panel').classList.contains('open')));$('library-close').addEventListener('click',()=>openLibrary(false));$('inspector-toggle').addEventListener('click',()=>setInspector(!$('inspector').classList.contains('open')));$('inspector-close').addEventListener('click',()=>setInspector(false));$('sidebar-backdrop').addEventListener('click',()=>{openLibrary(false);setInspector(false);});
$('archive-form').addEventListener('submit',submitDialog);for(const id of ['dialog-cancel','dialog-close'])$(id).addEventListener('click',()=>$('archive-dialog').close());
$('retry-map').addEventListener('click',()=>state.layer&&openLayer(state.layer));
$('zoom-in').addEventListener('click',()=>zoom(1.4));$('zoom-out').addEventListener('click',()=>zoom(1/1.4));$('fit-map').addEventListener('click',fitMap);
for(const key of Object.keys(state.layers))$('layer-'+key).addEventListener('change',e=>{state.layers[key]=e.target.checked;if(key==='textures'){state.overview=null;state.chunks.clear();}scheduleRender();});
canvas.addEventListener('wheel',event=>{if(!state.map)return;event.preventDefault();const p=pointerPosition(event);zoom(Math.exp(-event.deltaY*.0015),p.x,p.y);},{passive:false});
canvas.addEventListener('pointerdown',event=>{if(!state.map||event.button!==0)return;const p=pointerPosition(event);state.drag={pointer:event.pointerId,x:p.x,y:p.y,lastX:p.x,lastY:p.y,moved:false};canvas.setPointerCapture(event.pointerId);renderer.interaction(true);$('hover-tooltip').hidden=true;});
canvas.addEventListener('pointermove',event=>{const p=pointerPosition(event),d=state.drag;if(d&&d.pointer===event.pointerId){if(Math.hypot(p.x-d.x,p.y-d.y)>4)d.moved=true;if(d.moved){state.view.x+=p.x-d.lastX;state.view.y+=p.y-d.lastY;scheduleRender();}d.lastX=p.x;d.lastY=p.y;}else updateHover(event);});
canvas.addEventListener('pointerup',event=>{const d=state.drag;if(!d||d.pointer!==event.pointerId)return;state.drag=null;renderer.interaction(false);if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);if(!d.moved&&measure){measureClick(pointerPosition(event));return;}if(!d.moved&&clickPin(pointerPosition(event)))return;if(!d.moved&&state.point){state.point=null;scheduleRender();renderResults();}});
canvas.addEventListener('pointercancel',()=>{state.drag=null;renderer.interaction(false);});canvas.addEventListener('pointerleave',()=>$('hover-tooltip').hidden=true);
const corners = [['.identity','存档信息'],['.capture','扫描工具'],['.map-statusbar','地图尺寸和缩放比例']].map(([selector,label])=>{
  const panel=document.querySelector(selector);
  const toggle=node('button','corner-toggle');
  toggle.type='button';
  function fold(collapsed){
    panel.classList.toggle('folded',collapsed);
    toggle.setAttribute('aria-expanded',String(!collapsed));
    toggle.title=(collapsed?'展开':'收起')+label+' · H 切换全部';
    toggle.setAttribute('aria-label',toggle.title);
    toggle.textContent=(selector==='.capture')!==collapsed?'›':'‹';
  }
  toggle.onclick=()=>fold(!panel.classList.contains('folded'));
  panel.append(toggle);
  fold(false);
  return {panel,fold};
});
document.addEventListener('keydown',event=>{
  if(event.key.toLowerCase()!=='h'||event.repeat||event.metaKey||event.ctrlKey||event.altKey||
     event.target.closest('input,textarea,select,dialog,[contenteditable]'))return;
  const collapse=corners.some(({panel})=>!panel.classList.contains('folded'));
  corners.forEach(({fold})=>fold(collapse));
});
document.addEventListener('keydown',event=>{if(nameDialog.open||scaleDialog.open||pinDialog.open||$('archive-dialog').open||$('help-dialog').open)return;if(event.key==='Escape'){if(measure)setMeasure(null);pinMode(false);showPanel(null);canvas.focus();}else if(/INPUT|TEXTAREA|SELECT/.test(event.target.tagName))return;else if(event.key==='/'){event.preventDefault();openLibrary(true);$('archive-search').focus();}else if(event.key==='+'||event.key==='='){event.preventDefault();zoom(1.4);}else if(event.key==='-')zoom(1/1.4);else if(event.key.toLowerCase()==='f')fitMap();});
new ResizeObserver(resize).observe(stage);resize();renderLayerTabs();
Promise.allSettled([loadArt(),api('/api/entity-names').then(names=>{entityNames=names;}).catch(e=>toast(e.message))
  .then(()=>refreshArchives({selectFirst:true})).catch(e=>toast(errorText(e)))]);
})();
