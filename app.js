'use strict';
const $=id=>document.getElementById(id);
function el(tag,parent,text,cls){
 const e=document.createElement(tag);
 if(text!=null)e.textContent=text;
 if(cls)e.className=cls;
 parent.append(e);return e;
}
function btn(parent,text,fn){
 const b=el('button',parent,text);b.onclick=fn;return b;
}
const date=t=>t?new Date(t*1000).toLocaleDateString('zh-CN'):'日期未知';
const selected=new Set(),versions=new Map(),collapsed=new Set(),positions=new Map();
let chats=[],current,links,byID,treeMode=false,single=false,db,busy=false;
const version=c=>versions.get(c.id)||0;
const path=c=>c.versions[version(c)];
const query=()=>$('search').value.trim().toLowerCase();
let results=[],folders=new Map(),filter='';
const folder=c=>folders.get(Projects.key(c));
function rebuildProjects(){
 folders=Projects.groups(chats);
 const sel=$('project');
 if(!folders.has(filter))filter='';
 sel.replaceChildren();
 sel.add(new Option('全部项目和主空间 · '+chats.length,''));
 for(const g of folders.values())sel.add(new Option(g.title+' · '+g.members.length,g.key));
 sel.value=filter;
 $('manage').disabled=![...folders.values()].some(g=>g.pid);
}
$('project').onchange=()=>{
 filter=$('project').value;single=false;
 const g=folders.get(filter);
 if(g){
  if(!treeMode&&current)positions.set(current.id,$('body').scrollTop);
  if(!g.members.includes(current))current=g.members[0];
  collapsed.delete(g.id);for(const member of g.members)collapsed.delete(member.id);
 }
 $('list').scrollTop=0;list();
 if(treeMode)draw('fit');else read();
};
$('manage').onclick=()=>{
 const box=$('names');box.replaceChildren();
 const inputs=[];
 for(const g of folders.values()){
  if(!g.pid)continue;
  const row=el('div',box,null,'nameRow');
  el('small',row,g.pid+' · '+g.members.length+' 个对话');
  el('span',row,'导入名 · '+(g.original||'未提供'));
  const input=el('input',row);input.setAttribute('aria-label',g.title);input.maxLength=200;input.placeholder=g.original||'输入项目名';input.value=g.alias||'';
  inputs.push([g,input]);
  for(const old of Naming.history(g.members[0].projectHistory))btn(row,'曾用名 · '+old,()=>{input.value=old});
  el('span',row,g.members.slice(0,4).map(Naming.display).join('、'));
 }
 $('matchLink').value='';
 $('matchLink').oninput=e=>{
  const href=e.target.value.trim();
  const found=inputs.find(([g])=>href.includes(g.pid));
  if(!found){$('matchInfo').textContent='没有找到对应的项目 ID';return}
  const [g,input]=found;
  const slug=href.split(g.pid)[1].split(/[/?#]/)[0].replace(/^-/,'');
  try{if(slug&&!input.value)input.value=decodeURIComponent(slug).replace(/-/g,' ').slice(0,200)}catch{}
  $('matchInfo').textContent='已匹配 '+g.pid+'，请核对名称';
  input.focus();input.select();
 };
 $('matchInfo').textContent='';
 $('saveNames').onclick=async()=>{
  const aliases=new Map(inputs.map(([g,input])=>[g.key,input.value.trim()]));
  const rows=chats.map(c=>{
   const name=aliases.get(Projects.key(c));
   if(name===undefined||name===(c.projectAlias||''))return c;
   const history=[...new Set([...Naming.history(c.projectHistory),c.projectAlias])].filter(x=>x&&x!==name&&x!==c.projectName);
   return {...c,projectAlias:name,projectHistory:history};
  });
  try{
   if(db)await transaction(s=>{for(const c of rows)if(c.projectId)s.put(c)},'readwrite');
   const tree=treeMode;if(!tree)positions.set(current.id,$('body').scrollTop);
   $('projectsDialog').close();reload(rows);if(tree)show(true);
   setStatus(db?'已保存本地项目名':'临时模式 · 请及时备份');
  }catch(e){alert(e.message)}
 };
 $('projectsDialog').showModal();
};
$('dismissNames').onclick=()=>$('projectsDialog').close();

function setStatus(s){$('state').textContent=s;$('state').title=s}
function transaction(task,mode='readonly'){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('chats',mode);
  tx.onabort=()=>reject(tx.error||Error('本地存储失败'));
  const req=task(tx.objectStore('chats'));
  tx.oncomplete=()=>resolve(req?.result);
 });
}
async function start(){
 $('add').disabled=$('pick').disabled=true;
 try{
  db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open('gpt-archive',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('chats',{keyPath:'id'});
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  reload(await transaction(s=>s.getAll()));
 }catch(e){db=null;reload([]);setStatus('临时模式 · 无法访问数据库');alert('本地存储不可用，关闭后需重新导入。\n'+e.message)}
 $('add').disabled=$('pick').disabled=false;
}
function reload(rows){
 chats=rows.sort((a,b)=>b.updated-a.updated);
 byID=new Map(chats.map(c=>[c.id,c]));links=Core.forest(chats);rebuildProjects();collapsed.clear();
 let last;try{last=localStorage.getItem('last')}catch{}
 current=byID.get(current?.id||last)||chats[0];
 setStatus((db?'本机保存':'临时模式')+' · '+chats.length+' 个聊天');
 $('export').disabled=$('map').disabled=!current;
 $('welcome').hidden=!!current;$('head').hidden=!current;
 show(false);
}
async function importFiles(files){
 if(busy||!files.length||!byID)return;
 busy=true;$('add').disabled=$('pick').disabled=true;
 try{
  setStatus('正在校验档案…');
  const batch=[];
  for(const file of files)for(const c of await (/\.gpta$/i.test(file.name)?Portable.read(file):Core.read(file)))batch.push(c);
  const {changes,renames}=Naming.combine(byID,batch);
  if(db&&changes.size)await transaction(s=>{for(const c of changes.values())s.put(c)},'readwrite');
  for(const [id,c] of changes){byID.set(id,c);versions.delete(id);positions.delete(id)}
  filter='';single=false;$('search').value='';reload([...byID.values()]);
  setStatus((db?'已保存':'临时载入')+' · 新增或更新 '+changes.size+' 个');
  if(renames.size)showDifferences(renames);
 }catch(e){setStatus('导入失败');alert('导入失败，原有档案已保留。\n'+e.message)}
 finally{busy=false;$('add').disabled=$('pick').disabled=false}
}
$('pick').onclick=$('add').onclick=()=>$('file').click();
$('file').onchange=e=>{importFiles([...e.target.files]);e.target.value=''};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{e.preventDefault();importFiles([...e.dataTransfer.files])};
function check(parent,c){
 const x=el('input',parent);x.type='checkbox';x.checked=selected.has(c.id);
 x.setAttribute('aria-label','选择 '+Naming.display(c));
 x.onchange=()=>{if(x.checked)selected.add(c.id);else selected.delete(c.id);sync()};
 x.dataset.choice=c.id;
}
function sync(){
 for(const x of document.querySelectorAll('[data-choice]'))x.checked=selected.has(x.dataset.choice);
 $('export').textContent=selected.size?'导出所选 ('+selected.size+')':'导出 MD';
}
function list(){
 const q=query(),box=$('list');
 const scroll=box.scrollTop;box.replaceChildren();results=[];
 for(const c of chats){
  if(filter&&Projects.key(c)!==filter)continue;
  const hits=[],seen=new Set();
  if(q)for(const v of new Set([version(c),...c.versions.keys()])){
   c.versions[v].forEach((m,i)=>{
    if(!seen.has(m.id)&&m.body.toLowerCase().includes(q)){
     hits.push({v,i,body:m.body});seen.add(m.id);
    }
   });
  }
  if(!hits.length){if(q&&!Naming.search(c,q)&&![folder(c).title,folder(c).original,...Naming.history(c.projectHistory)].some(v=>v&&v.toLowerCase().includes(q)))continue;hits.push(null)}
  results.push(c);
  for(const h of hits){
   const row=el('div',box,null,'row'+(c===current?' active':''));
   check(row,c);
   const b=btn(row,'',()=>{if(h)versions.set(c.id,h.v);openChat(c,h?.i)});
   el('b',b,Naming.display(c));b.title=Naming.display(c)+(c.titleAlias?' · 导入名 '+c.title:'');
   if(h){
    const pos=h.body.toLowerCase().indexOf(q);
    el('small',b,'V'+(h.v+1)+' · '+h.body.slice(Math.max(0,pos-9),pos+45));
   }else el('small',b,folder(c).title+' · '+date(c.updated)+' · '+path(c).length+' 条'+(links.has(c.id)?' · 分支':'')+(c.versions.length>1?' · '+c.versions.length+' 版':''));
  }
 }
 $('count').textContent=results.length+' 个对话';sync();box.scrollTop=scroll;
 if(!results.length&&q)el('p',box,'没有匹配的对话');
}
function jump(i){$('body').children[i]?.scrollIntoView({block:'start'})}
function read(i){
 if(!current)return;
 const c=current,messages=path(c),body=$('body'),q=query();
 $('title').textContent=Naming.display(c);$('title').title='导入名 · '+c.title;
 $('meta').textContent=folder(c).title+' · '+date(c.created)+' · '+messages.length+' 条消息';
 const link=links.get(c.id);
 if(link){
  const source=byID.get(link.parent);
  $('meta').textContent+=' · 推测分支自 ';
  const cross=folder(source)!==folder(c);
  const go=btn($('meta'),(cross?folder(source).title+' / ':'')+Naming.display(source)+' ↗',()=>{
   if(cross){filter='';$('project').value=''}
   openChat(source);
  });
  go.className='origin';
 }
 $('meta').title=$('meta').textContent;
 const sel=$('versions');sel.replaceChildren();sel.hidden=c.versions.length<2;
 c.versions.forEach((v,j)=>sel.add(new Option((j?'版本 '+(j+1):'当前路径')+' · '+v.length+' 条',j)));
 sel.value=version(c);
 body.replaceChildren();$('questions').replaceChildren();
 let n=0;
 releasePictures();
 const remaining=new Set(c.pictures||[]);
 messages.forEach((m,j)=>{
  const user=m.role==='user',a=el('article',body,null,m.role);
  if(user){
   n++;
   const b=btn($('questions'),'Q'+n+'　'+m.body.slice(0,80),()=>jump(j));b.title=m.body;
  }
  const by=el('div',a,user?'Q'+n+'　我':'ChatGPT','by');
  el('small',by,[m.time?new Date(m.time*1000).toLocaleString('zh-CN'):'',m.model].filter(Boolean).join(' · '));
  const t=el('div',a,null,'text');
  if(!rawView)renderText(t,m.body.replace(/\[附件 · image_asset_pointer\]/g,()=>m.files?.some(id=>c.pictures?.some(p=>p.id===id&&p.blob))?'':'[图片缺失]'),q);
  else {
  if(!q)t.textContent=m.body;
  else {
   let start=0;
   const re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi');
   for(const hit of m.body.matchAll(re)){
    t.append(m.body.slice(start,hit.index));el('mark',t,hit[0]);start=hit.index+hit[0].length;
   }
   t.append(m.body.slice(start));
  }}
  for(const item of remaining)if(item.mid===m.id||m.files?.includes(item.id)){picture(a,item);remaining.delete(item)}
 });
 if(!messages.length)el('p',body,'此路径没有可显示的文字消息。');
 if(remaining.size){
  const gallery=el('article',body,null,'gallery');
  el('div',gallery,'本对话的其他图片 · '+remaining.size,'by');
  el('small',gallery,'文件库记录，未定位到当前路径中的具体消息');
  for(const item of remaining)picture(gallery,item);
 }
 body.scrollTop=positions.get(c.id)||0;
 if(i!=null)jump(i);
}
function openChat(c,i){
 if(!treeMode&&current&&current!==c)positions.set(current.id,$('body').scrollTop);
 current=c;try{localStorage.setItem('last',c.id)}catch{}
 show(false,i);
 $('list').querySelector('.active')?.scrollIntoView({block:'nearest'});
}
function show(tree,i){
 if(tree&&!treeMode&&current)positions.set(current.id,$('body').scrollTop);
 treeMode=tree;
 $('tree').hidden=!tree;$('reader').hidden=$('outline').hidden=tree;
 $('read').classList.toggle('active',!tree);$('map').classList.toggle('active',tree);
 list();if(tree)draw('focus');else read(i);
}
$('versions').onchange=e=>{versions.set(current.id,+e.target.value);positions.delete(current.id);list();read(0)};
$('read').onclick=()=>show(false);
$('map').onclick=()=>{
 if(treeMode||!current)return;
 single=false;show(true);
 if(!filter){for(const g of folders.values())collapsed.add(g.id);draw('fit')}
};
$('locate').onclick=()=>show(true);
$('search').oninput=()=>{list();if(treeMode)draw();else if(current){positions.set(current.id,$('body').scrollTop);read()}};
document.onkeydown=e=>{if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();$('search').focus()}};
$('all').onclick=()=>{for(const c of results)selected.add(c.id);sync()};
$('clear').onclick=()=>{selected.clear();sync()};

const canvas=$('tree'),world=$('world');
let x=0,y=0,scale=1,drag;
function transform(){world.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')'}
function zoom(next,cx=canvas.clientWidth/2,cy=canvas.clientHeight/2){
 next=Math.max(.025,Math.min(2,next));x=cx-(cx-x)*next/scale;y=cy-(cy-y)*next/scale;scale=next;transform();
}
canvas.onwheel=e=>{e.preventDefault();const r=canvas.getBoundingClientRect();zoom(scale*Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)};
canvas.onpointerdown=e=>{if(e.target.closest('button,input,.tools,.node'))return;drag=[e.clientX-x,e.clientY-y];canvas.setPointerCapture(e.pointerId)};
canvas.onpointermove=e=>{if(drag){x=e.clientX-drag[0];y=e.clientY-drag[1];transform()}};
canvas.onlostpointercapture=canvas.onpointerup=()=>drag=null;
function draw(action){
 world.replaceChildren();
 const {children,roots,parents}=Projects.layout(chats,links,folders,filter);
 const boxes=new Map();
 let root=current;
 while(parents.has(root.id)){
  root=byID.get(parents.get(root.id));
  if(action==='focus')collapsed.delete(root.id);
 }
 if(action==='focus')collapsed.delete(folder(current).id);
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');world.append(svg);
 let bottom=0,right=0,focus;
 const matches=new Set(results);
 function place(c,depth){
  const left=depth*316,kids=children.get(c.id);
  const subs=collapsed.has(c.id)?[]:kids.map(child=>place(child,depth+1));
  const top=subs.length?(subs[0]+subs.at(-1))/2:bottom;
  if(!subs.length)bottom+=105;
  right=Math.max(right,left+244);
  if(c===current)focus=[left+122,top+39];
  for(const t of subs){
   const curve=document.createElementNS(svg.namespaceURI,'path');
   curve.setAttribute('d','M'+(left+244)+' '+(top+39)+' C'+(left+280)+' '+(top+39)+' '+(left+280)+' '+(t+39)+' '+(left+316)+' '+(t+39));
   curve.setAttribute('fill','none');curve.setAttribute('stroke','#8aafa2');curve.setAttribute('stroke-width','2');svg.append(curve);
  }
  const box=el('div',world,null,'node'+(c===current?' active':'')+(query()&&matches.has(c)?' hit':''));
  box.style.left=left+'px';box.style.top=top+'px';boxes.set(c.id,box);
  function toggle(){
   const old=box.offsetTop;
   if(collapsed.has(c.id))collapsed.delete(c.id);else collapsed.add(c.id);
   const next=draw();
   y+=(old-next.get(c.id).offsetTop)*scale;transform();
  }
  if(c.folder){
   box.classList.add('folderNode');
   const b=btn(box,'',toggle);
   el('b',b,c.title);el('small',b,c.members.length+' 个对话 · '+kids.length+' 条根对话');
   b.title=c.title+' '+c.pid+' · 点击展开或收起';
  }else{
   check(box,c);
   const b=btn(box,'',()=>openChat(c));el('b',b,Naming.display(c));
   const l=links.get(c.id),cross=l&&!parents.has(c.id);
   el('small',b,path(c).length+' 条 · '+(cross?'跨项目分支 ↗':l?'共同开头 '+l.n+' 条':date(c.created)));
   b.title=Naming.display(c)+(l?'\n推测来自 '+folder(byID.get(l.parent)).title+' / '+Naming.display(byID.get(l.parent)):'');
  }
  if(kids.length)btn(box,collapsed.has(c.id)?'＋'+kids.length:'−',toggle);
  return top;
 }
 for(const r of single?[root]:roots){place(r,0);bottom+=18}
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(action==='fit'){
  scale=Math.max(.025,Math.min(1,(w-48)/right,(h-130)/bottom));
  x=(w-right*scale)/2;y=76+(h-122-bottom*scale)/2;
 }else if(action==='focus'&&focus){
  scale=Math.max(.65,scale);x=Math.max(24,w/2-focus[0]*scale);y=h/2-focus[1]*scale;
 }
 $('scope').textContent=single?'返回项目':'聚焦单树';transform();return boxes;
}
$('scope').onclick=()=>{single=!single;draw(single?'fit':'focus')};
$('expand').onclick=()=>{collapsed.clear();draw('fit')};
$('fold').onclick=()=>{for(const c of [...chats,...folders.values()])collapsed.add(c.id);draw('fit')};
$('fit').onclick=()=>draw('fit');
$('plus').onclick=()=>zoom(scale*1.25);$('minus').onclick=()=>zoom(scale/1.25);

let order=[];
function preview(){
 $('order').replaceChildren();
 $('summary').textContent=order.length+' 篇 · '+order.reduce((s,c)=>s+path(c).length,0)+' 条消息（去重前）';
 $('dedup').disabled=order.length===1;
 order.forEach((c,i)=>{
  const row=el('div',$('order'),null,'item');
  el('span',row,(i+1)+'. '+Naming.display(c)+' · V'+(version(c)+1),'grow');
  for(const d of [-1,1])btn(row,d<0?'↑':'↓',()=>{[order[i],order[i+d]]=[order[i+d],order[i]];preview()}).disabled=!order[i+d];
 });
}
$('export').onclick=()=>{
 order=selected.size?[...selected].map(id=>byID.get(id)):[current];
 preview();$('dialog').showModal();
};
$('cancel').onclick=()=>$('dialog').close();
$('save').onclick=async()=>{
 const md=Core.markdown(order.map(c=>[{...c,exportProject:folder(c).title},path(c)]),$('dedup').checked);
 const file=new Blob([md],{type:'text/markdown;charset=utf-8'});
 const name='GPT-Archive-'+new Date().toISOString().slice(0,10)+'.md';
 try{
  if(window.showSaveFilePicker){
   const handle=await window.showSaveFilePicker({suggestedName:name});
   const stream=await handle.createWritable();await stream.write(file);await stream.close();
  }else{
   const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  $('dialog').close();
 }catch(e){if(e.name!=='AbortError')alert(e.message)}
};
let rawView=false;
$('format').onclick=()=>{rawView=!rawView;$('format').textContent=rawView?'排版':'原文';positions.set(current.id,$('body').scrollTop);read()};
$('closeViewer').onclick=()=>$('viewer').close();
$('viewer').onclose=()=>$('large').removeAttribute('src');
start();

function appearance(){
 const root=document.documentElement,system=matchMedia('(prefers-color-scheme: dark)');
 const mode=$('mode'),accent=$('accent'),opacity=$('opacity');
 let wallpaper='';
 function apply(){
  root.dataset.mode=mode.value==='auto'?(system.matches?'dark':'light'):mode.value;
  root.style.setProperty('--accent',accent.value);
  root.style.setProperty('--amount',wallpaper?opacity.value+'%':'0%');
  root.style.setProperty('--wall',wallpaper?'url("'+wallpaper+'")':'none');
  try{localStorage.setItem('look',JSON.stringify([mode.value,accent.value,opacity.value,wallpaper]))}
  catch{setStatus('外观仅在本次打开时生效')}
 }
 try{
  const config=JSON.parse(localStorage.getItem('look'));
  if(config){[mode.value,accent.value,opacity.value]=config;if(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(config[3]))wallpaper=config[3]}
 }catch{}
 system.onchange=mode.onchange=opacity.oninput=accent.oninput=apply;
 $('theme').onclick=()=>$('settings').showModal();
 $('done').onclick=()=>$('settings').close();
 for(const color of ['#156450','#2860ae','#7152a6','#b24068','#bd5324','#426168']){
  const swatch=btn($('swatches'),'',()=>{accent.value=color;apply()});
  swatch.style.background=color;swatch.title=color;swatch.setAttribute('aria-label',color);
 }
 $('chooseBg').onclick=()=>$('wall').click();
 $('wall').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>32*1024*1024)throw Error('请选择 32 MiB 内的 PNG、JPEG 或 WebP');
   const img=await createImageBitmap(file),canvas=document.createElement('canvas');
   const ratio=Math.min(1,1680/Math.max(img.width,img.height));
   canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));
   canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);img.close();
   wallpaper=canvas.toDataURL('image/jpeg',.8);apply();
  }catch(err){alert('背景读取失败 · '+err.message)}
 };
 $('removeBg').onclick=()=>{wallpaper='';apply()};
 $('reset').onclick=()=>{wallpaper='';mode.value='auto';accent.value='#156450';opacity.value=24;apply()};
 apply();
}
appearance();

$('storage').onclick=()=>{
 const pictures=new Map(chats.flatMap(c=>(c.pictures||[]).filter(p=>p.blob).map(p=>[p.id,p.blob.size])));
 const mb=[...pictures.values()].reduce((a,b)=>a+b,0)/1048576;
 $('storeStats').textContent=chats.length+' 个聊天 · '+pictures.size+' 张图片（图片合计 '+mb.toFixed(1)+' MiB）';
 $('storeInfo').textContent=db?'当前浏览器配置中的 IndexedDB → gpt-archive → chats。外观保存在同一环境的本地存储。清理站点数据可能删除这些内容。':'当前为临时模式，请在关闭窗口前备份。';
 $('profileURL').textContent=/Edg\//.test(navigator.userAgent)?'edge://version':'chrome://version';
 $('backup').disabled=!chats.length||busy;
 $('backupStatus').textContent='';
 $('storeDialog').showModal();
};
$('storeClose').onclick=()=>$('storeDialog').close();
$('restore').onclick=()=>$('backupFile').click();
$('backupFile').onchange=e=>{
 const f=e.target.files[0];e.target.value='';
 if(f){$('storeDialog').close();importFiles([f])}
};
$('backup').onclick=async()=>{
 const msg=$('backupStatus'),name='GPT-Archive-'+new Date().toISOString().slice(0,10)+'.gpta';
 $('backup').disabled=true;
 try{
  const file=Portable.pack(chats);
  if(window.showSaveFilePicker){
   const h=await window.showSaveFilePicker({suggestedName:name});
   const writable=await h.createWritable();await writable.write(file);await writable.close();
   msg.textContent='已保存 '+h.name+' · '+(file.size/1048576).toFixed(1)+' MiB';
  }else{
   const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;a.click();
   setTimeout(()=>URL.revokeObjectURL(a.href),60000);msg.textContent='请在浏览器下载记录中查看文件。';
  }
 }catch(e){msg.textContent=e.name==='AbortError'?'已取消保存':e.message}
 finally{$('backup').disabled=false}
};

function editName(c){
 if(!c||busy)return;
 const input=$('alias'),box=$('sourceNames');
 input.value=c.titleAlias||'';
 box.replaceChildren();
 el('small',box,'导入名 · 清空本地名称即可使用');
 btn(box,c.title,()=>{input.value='';input.focus()});
 const history=Naming.history(c.titleHistory);
 if(history.length)el('small',box,'其他名称 · 点击设为本地名');
 for(const name of history)btn(box,name,()=>{input.value=name;input.focus()});
 $('renameForm').onsubmit=async e=>{
  e.preventDefault();
  if(busy||byID.get(c.id)!==c)return;
  const alias=input.value.trim();
  const past=[...new Set([...history,c.titleAlias])].filter(t=>t&&t!==alias&&t!==c.title);
  const row={...c,titleAlias:alias,titleHistory:past};
  $('saveRename').disabled=true;
  try{
   if(db)await transaction(s=>s.put(row),'readwrite');
   byID.set(c.id,row);chats[chats.indexOf(c)]=row;
   const group=folder(c);
   group.members[group.members.indexOf(c)]=row;
   if(current===c){
    current=row;
    $('title').textContent=Naming.display(row);
   }
   $('renameDialog').close();list();
   if(treeMode)draw();
   else if(current!==row&&links.get(current.id)?.parent===row.id){positions.set(current.id,$('body').scrollTop);read()}
   if($('differences').open)diffList();
   setStatus(db?'名称已保存':'临时模式 · 请及时备份');
  }catch(err){alert(err.message)}
  finally{$('saveRename').disabled=false}
 };
 $('renameDialog').showModal();input.focus();input.select();
}
let changedNames=[];
function diffList(){
 const box=$('diffRows');box.replaceChildren();
 for(const id of changedNames){
  const c=byID.get(id);
  const b=btn(box,'',()=>editName(c));
  el('b',b,Naming.display(c));
  el('span',b,'导入名 · '+c.title);
  if(c.titleHistory?.length)el('span',b,'其他名称 · '+c.titleHistory.join(' / '));
 }
}
function showDifferences(ids){
 changedNames=[...ids];diffList();$('differences').showModal();
}
$('closeDiff').onclick=()=>$('differences').close();
$('rename').onclick=()=>editName(current);
$('cancelRename').onclick=()=>$('renameDialog').close();
