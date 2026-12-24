'use strict';
// Portable snapshot of normalized chats and raster images. No scripts or original ZIP.
const Portable=(()=>{
 const magic='GPTA003\n';
 const fail=()=>{throw Error('备份格式不正确或数据不完整')};
 function pack(chats){
  const chunks=[],seen=new Map();
  const rows=chats.map(c=>({...c,pictures:(c.pictures||[]).map(({blob,...p})=>{
   if(blob&&!seen.has(p.id)){seen.set(p.id,chunks.length);chunks.push(blob)}
   return {...p,index:blob?seen.get(p.id):-1};
  })}));
  const header=new Blob([JSON.stringify({rows,images:chunks.map(b=>[b.size,b.type])})]);
  if(header.size>256*1024*1024)throw Error('备份文字数据超过 256 MiB');
  return new Blob([magic,String(header.size).padStart(12,'0'),header,...chunks],{type:'application/octet-stream'});
 }
 async function read(file){
  const prefix=await file.slice(0,20).text(),size=Number(prefix.slice(8));
  if(!prefix.startsWith(magic)||!Number.isInteger(size)||size<1||size>256*1024*1024||size+20>file.size)fail();
  let pos=size+20;
  const {rows,images}=JSON.parse(await file.slice(20,pos).text());
  if(!Array.isArray(rows)||!rows.length||!Array.isArray(images))fail();
  const blobs=images.map(([len,type])=>{
   if(!Number.isInteger(len)||len<1||len>32*1024*1024||typeof type!=='string'||!/^image\/(png|jpeg|gif|webp)$/.test(type))fail();
   const start=pos;pos+=len;return file.slice(start,pos,type);
  });
  if(pos!==file.size)fail();
  for(const c of rows){
   if(!c.id||typeof c.id!=='string'||typeof c.title!=='string'||!Number.isFinite(c.created)||!Number.isFinite(c.updated)||!Array.isArray(c.versions)||!c.versions.length||!Array.isArray(c.pictures))fail();
   for(const v of c.versions){
    if(!Array.isArray(v))fail();
    for(const m of v)if(typeof m.id!=='string'||!['user','assistant'].includes(m.role)||typeof m.body!=='string'||(m.files!=null&&!Array.isArray(m.files))||(m.time!=null&&(!Number.isFinite(m.time)||Math.abs(m.time)>8.64e12)))fail();
   }
   for(const p of c.pictures){
    if(typeof p.name!=='string'||typeof p.id!=='string'||!Number.isInteger(p.index)||p.index< -1||p.index>=blobs.length)fail();
    p.blob=blobs[p.index];delete p.index;
   }
  }
  return rows;
 }
 return {pack,read};
})();
if(typeof module!=='undefined')module.exports=Portable;
