'use strict';
const Projects=(()=>{
 const clean=v=>typeof v==='string'?v.trim().slice(0,200):'';
 const id=v=>clean(v).replace(/^(?:g-p-)?([a-f0-9-]{32,36})$/i,(_,s)=>'g-p-'+s.replaceAll('-','').toLowerCase());
 function fields(c){
  const template=clean(c.conversation_template_id)||clean(c.gizmo_id);
  const key=id(c.project_id)||id(c.project?.id)||id(c.project?.project_id)||(/^g-p-/.test(template)?id(template):'');
  const name=clean(c.project_name)||clean(c.project_title)||clean(c.project?.name)||clean(c.project?.title)||(key?clean(c.gizmo_name):'');
  return {projectId:key,projectName:name};
 }
 function enrich(chats,catalogs){
  const names=new Map(),members=new Map();
  function add(map,key,value){
   if(key&&value)map.set(key,map.has(key)&&map.get(key)!==value?null:value);
  }
  for(const doc of catalogs){
   const a=doc?.projects??doc?.items??doc;
   if(!a||typeof a!=='object')continue;
   for(const [index,p] of Object.entries(a)){
    if(!p)continue;
    const key=id(p.project_id)||id(p.id)||id(p.gizmo_id)||(!Array.isArray(a)?id(index):'');
    if(!key)continue;
    add(names,key,clean(p.name)||clean(p.title)||clean(p.project_name)||clean(p.display?.name)||clean(p));
    const ids=p.conversation_ids||p.conversations;
    if(Array.isArray(ids))for(const item of ids)add(members,clean(item?.conversation_id)||clean(item?.id)||clean(item),key);
   }
  }
  for(const c of chats){
   if(!c.projectId&&members.get(c.id))c.projectId=members.get(c.id);
   if(!c.projectId)c.projectName='';
   if(!c.projectName&&names.get(c.projectId))c.projectName=names.get(c.projectId);
  }
 }
 const key=c=>typeof c.projectId==='string'?(c.projectId?'id:'+c.projectId:'none'):'unknown';
 function groups(chats){
  const map=new Map();
  for(const c of chats){
   const k=key(c);
   if(!map.has(k))map.set(k,{key:k,id:Symbol(k),folder:true,members:[],pid:clean(c.projectId)});
   const g=map.get(k);g.members.push(c);
   g.alias ||= clean(c.projectAlias);g.original ||= clean(c.projectName);
  }
  for(const g of map.values()){
   g.title=g.key==='none'?'主空间':g.key==='unknown'?'旧档案 · 请重导 ZIP':g.alias||g.original||'待命名 · '+g.pid.slice(-8);
  }
  return new Map([...map].sort(([,a],[,b])=>(a.key==='none'?0:a.pid?1:2)-(b.key==='none'?0:b.pid?1:2)||a.title.localeCompare(b.title,'zh-CN')));
 }
 function layout(chats,links,folders,filter){
  const children=new Map(),parents=new Map(),roots=[];
  for(const c of chats)children.set(c.id,[]);
  for(const g of folders.values()){
   if(filter&&filter!==g.key)continue;
   roots.push(g);children.set(g.id,[]);
   const ids=new Set(g.members.map(c=>c.id));
   for(const c of g.members){
    const parent=links.get(c.id)?.parent;
    if(children.has(parent)&&ids.has(parent)){
     children.get(parent).push(c);parents.set(c.id,parent);
    }else children.get(g.id).push(c);
   }
  }
  return {roots,children,parents};
 }
 return {fields,enrich,key,groups,layout};
})();
if(typeof module!=='undefined')module.exports=Projects;
