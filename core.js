'use strict';
const Core=(()=>{
const projects=typeof module!=='undefined'?require('./projects.js'):Projects;
const normalize=s=>String(s||'').trim().toLowerCase();
function parse(c){
 const map=c.mapping, id=c.conversation_id||c.id;
 if(!map||!id||typeof id!=='string') throw Error('缺少对话 ID 或 mapping');
 const nodes=new Map(Object.entries(map)), parents=new Set(),msgs=new Map();
 let hint='';
 for(const [key,n] of nodes){
  if(n.parent)parents.add(n.parent);
  const m=n.message,role=m?.author?.role,a=m?.content,meta=m?.metadata||{};
  if(meta.branching_from_conversation_title)hint=meta.branching_from_conversation_title;
  if(!['user','assistant'].includes(role)||meta.is_visually_hidden_from_conversation||!['text','multimodal_text'].includes(a?.content_type)|| (m.recipient&&m.recipient!=='all'))continue;
  const body=(a.parts||[]).map(x=>typeof x==='string'?x:x?.text||x?.transcript||'[附件 · '+(x?.content_type||'未知类型')+']').join('\n').trim();
  const files=[...(a.parts||[]).filter(x=>x?.content_type==='image_asset_pointer').map(x=>x.asset_pointer?.split('/').pop()),...(meta.attachments||[]).filter(x=>x?.mime_type?.startsWith('image/')).map(x=>x?.id)].filter(Boolean);
  if(body||files.length)msgs.set(key,{files,id:m.id||key,role,body,time:m.create_time,model:meta.model_slug});
 }
 const leaves=[...nodes.keys()].filter(k=>!parents.has(k));
 const current=nodes.has(c.current_node)?c.current_node:leaves.at(-1);
 if(!current)throw Error('无法确定对话路径');
 const versions=[],seen=new Set();
 for(const end of new Set([current,...leaves])){
  const keys=[],visited=new Set();
  for(let k=end;k;k=nodes.get(k).parent){
   if(visited.has(k)||!nodes.has(k))throw Error('消息链断裂或循环');
   visited.add(k);if(msgs.has(k))keys.push(k);
  }
  const sig=JSON.stringify(keys);
  if(!seen.has(sig)){versions.push(keys.reverse().map(k=>msgs.get(k)));seen.add(sig)}
 }
 return {...projects.fields(c),id,title:String(c.title||'无标题'),created:+c.create_time||0,updated:+c.update_time||+c.create_time||0,hint,versions};
}
function prefix(a,b){
 let i=0;while(i<a.length&&i<b.length&&a[i].id===b[i].id&&a[i].role===b[i].role&&a[i].body===b[i].body)i++;return i;
}
function forest(chats){
 const groups=new Map(),links=new Map();
 for(const c of [...chats].sort((a,b)=>a.created-b.created)){
  const path=c.versions[0], candidates=new Map();
  for(const [p,v] of groups.get(path[0]?.id)||[]){
   if(!p.created||p.created>=c.created)continue;
   const n=prefix(path,v);
   if(n<2)continue;
   const score=n*2+Number(normalize(c.hint)===normalize(p.title));
   if(score>(candidates.get(p)?.score||0))candidates.set(p,{parent:p.id,n,score});
  }
  const best=[...candidates.values()].sort((a,b)=>b.score-a.score);
  if(best.length&&best[0].score!==best[1]?.score)links.set(c.id,best[0]);
  for(const v of c.versions)if(v.length){
   if(!groups.has(v[0].id))groups.set(v[0].id,[]);
   groups.get(v[0].id).push([c,v]);
  }
 }
 return links;
}
function markdown(rows,dedup){
 const sections=rows.map(([c,path],i)=>{
  let cut=0,source=0;
  if(dedup)for(let j=0;j<i;j++){
   const n=prefix(path,rows[j][1]);if(n>cut){cut=n;source=j+1}
  }
  const note=cut?'\n\n> 前 '+cut+' 条消息与第 '+source+' 篇相同，沿用其开头。':'';
  return '## '+(i+1)+' · '+(c.titleAlias||c.title).replace(/[\r\n]/g,' ')+(c.exportProject?'\n\n> 所属项目 · '+c.exportProject.replace(/[\r\n]/g,' '):'')+note+'\n\n'+path.slice(cut).map((m,j)=>
   '### '+(cut+j+1)+' · '+(m.role==='user'?'用户':'ChatGPT')+(m.time?' · '+new Date(m.time*1000).toISOString():'')+'\n\n'+m.body).join('\n\n');
 });
 return '# GPT Archive\n\n'+sections.join('\n\n---\n\n')+'\n';
}
async function read(file){
 const bytes=async(start,n)=>new Uint8Array(await file.slice(start,start+n).arrayBuffer());
 const view=a=>new DataView(a.buffer,a.byteOffset,a.length);
 const decode=a=>new TextDecoder('utf-8',{fatal:true}).decode(a);
 const limit=256*1024*1024;
 if(/\.json$/i.test(file.name)){
  if(file.size>limit)throw Error('JSON 超过 256 MiB');
  const doc=JSON.parse(await file.text());
  const out=(Array.isArray(doc)?doc:doc.conversations).map(parse);
  projects.enrich(out,[doc.projects]);return out;
 }
 const tail=await bytes(Math.max(0,file.size-65557),65557),t=view(tail);
 let i=tail.length-22;
 while(i>=0&&(t.getUint32(i,true)!==0x06054b50||i+22+t.getUint16(i+20,true)!==tail.length))i--;
 if(i<0)throw Error('ZIP 不完整或格式错误');
 const size=t.getUint32(i+12,true),start=t.getUint32(i+16,true);
 if(size>32*1024*1024||start===0xffffffff)throw Error('暂不支持 ZIP64 或超大目录');
 const dir=await bytes(start,size),d=view(dir),rows=[],entries=new Map(),catalogs=[];
 async function extract(entry,cap){
  const {pos,method,flags,len,packed,crc32}=entry;
  if(len>cap)throw Error('文件过大');
  const h=view(await bytes(pos,30)),off=pos+30+h.getUint16(26,true)+h.getUint16(28,true);
  if(h.getUint32(0,true)!==0x04034b50||flags&1||![0,8].includes(method)||off+packed>file.size)throw Error('不支持加密或特殊压缩格式');
  let stream=file.slice(off,off+packed).stream();
  if(method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
  const buf=new Uint8Array(len);let n=0;
  const reader=stream.getReader();
  for(;;){const {done,value}=await reader.read();if(done)break;buf.set(value,n);n+=value.length}
  let crc=-1;for(const b of buf)crc=table[(crc^b)&255]^(crc>>>8);
  if(n!==buf.length||(~crc>>>0)!==crc32)throw Error('ZIP 校验失败');
  return buf;
 }
 let total=0;
 for(let k=0;k<dir.length;){
  if(d.getUint32(k,true)!==0x02014b50)throw Error('ZIP 目录损坏');
  const u=n=>d.getUint16(k+n,true),l=n=>d.getUint32(k+n,true);
  const name=new TextDecoder().decode(dir.slice(k+46,k+46+u(28)));
  const entry={pos:l(42),method:u(10),flags:u(8),len:l(24),packed:l(20),crc32:l(16)};
  const base=name.split('/').pop();
  if(base)entries.set(base,entry);
  if(/^(projects|project_metadata|gizmos)\.json$/i.test(base)||/(?:^|\/)projects\/[^/]+\/metadata\.json$/i.test(name)){
   try{
    const doc=JSON.parse(decode(await extract(entry,16*1024*1024)));
    if(name.endsWith('/metadata.json'))catalogs.push([{id:name.split('/').at(-2),...(doc.project||doc)}]);
    else catalogs.push(doc);
   }catch{/* Optional metadata must not prevent reading valid conversations. */}
  }
  if(/^conversations(?:[-_]\d+)?\.json$/i.test(base)){
   total+=entry.len;if(total>limit)throw Error('对话数据超过 256 MiB');
   const doc=JSON.parse(decode(await extract(entry,limit)));
   if(doc.projects)catalogs.push(doc.projects);
   // Use the embedded ZIP timestamp only as a tie-breaker, never the download filename.
   const stamp=(u(14)>>>9)>0?u(14)*65536+u(12):0;
   for(const c of Array.isArray(doc)?doc:doc.conversations)rows.push({...parse(c),archiveStamp:stamp});
  }
  k+=46+u(28)+u(30)+u(32);
 }
 if(!rows.length)throw Error('未找到 conversations.json 中的对话');
 projects.enrich(rows,catalogs);
 const lib=entries.get('library_files.json');
 const info=lib?JSON.parse(decode(await extract(lib,32*1024*1024))):[];
 const catalog=new Map(),byThread=new Map(),cache=new Map();
 for(const f of Array.isArray(info)?info:[]){
  if(!f.file_id||f.trashed_at||!/^image\/(png|jpeg|webp|gif)$/i.test(f.mime_type||''))continue;
  catalog.set(f.file_id,f);
  if(!byThread.has(f.origination_thread_id))byThread.set(f.origination_thread_id,[]);
  byThread.get(f.origination_thread_id).push(f);
 }
 const direct=new Map();
 for(const name of entries.keys()){
  const match=name.match(/^(file[-_][a-z0-9]+)(?:[-.].*)?$/i);
  if(match)direct.set(match[1],name);
 }
 let remaining=384*1024*1024;
 async function picture(id){
  if(cache.has(id))return cache.get(id);
  const f=catalog.get(id),entry=entries.get(id+'.dat')||entries.get(direct.get(id)||id);
  const item={id,name:f?.file_name||id,time:Date.parse(f?.file_upload_time)||0,mid:f?.origination_message_id};
  cache.set(id,item);
  if(!entry){item.error='压缩包中未找到图片文件';return item}
  if(entry.len>Math.min(remaining,32*1024*1024)){item.error='图片超过本次读取上限';return item}
  remaining-=entry.len;
  try{
   const data=await extract(entry,32*1024*1024),sig=String.fromCharCode(...data.slice(0,12));
   const type=sig.startsWith('\x89PNG\r\n\x1a\n')?'png':sig.startsWith('\xff\xd8\xff')?'jpeg':/^GIF8[79]a/.test(sig)?'gif':sig.startsWith('RIFF')&&sig.endsWith('WEBP')?'webp':'';
   if(type)item.blob=new Blob([data],{type:'image/'+type});else item.error='不支持的图片格式';
  }catch{item.error='读取或校验失败'}
  return item;
 }
 for(const c of rows){
  const ids=new Set((byThread.get(c.id)||[]).map(f=>f.file_id));
  for(const m of c.versions.flat())for(const id of m.files)if(catalog.has(id)||direct.has(id)||entries.has(id+'.dat'))ids.add(id);
  c.pictures=[];
  for(const id of ids)c.pictures.push(await picture(id));
  c.pictures.sort((a,b)=>a.time-b.time);
 }
 return rows;
}
const table=Array.from({length:256},(_,v)=>{for(let b=0;b<8;b++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v});
return {read,forest,markdown,parse,prefix};
})();
if(typeof module!=='undefined')module.exports=Core;
