'use strict';
// Source titles stay independent of local labels so branch inference always sees the export.
const Naming=(()=>{
 const clean=s=>typeof s==='string'?s.trim():'';
 const history=v=>Array.isArray(v)?v.map(clean).filter(Boolean):[];
 const unique=(...parts)=>[...new Set(parts.flat().filter(Boolean))];
 const display=c=>clean(c.titleAlias)||c.title;
 const search=(c,q)=>[display(c),c.title,...history(c.titleHistory)].some(s=>s.toLowerCase().includes(q));
 const stamp=c=>Number.isSafeInteger(c.archiveStamp)?c.archiveStamp:0;
 function compare(a,b){
  if(a.updated!==b.updated)return a.updated-b.updated;
  if(stamp(a)&&stamp(b))return stamp(a)-stamp(b);
  return 0;
 }
 function merge(old,incoming){
  if(!old)return incoming;
  const relation=compare(incoming,old);
  const preferred=relation>0?incoming:old;
  const c={...preferred};
  const project=preferred.projectId===undefined?(old.projectId===undefined?incoming:old):preferred;
  c.projectId=project.projectId;
  c.projectName=project.projectName;
  c.projectAlias=project.projectAlias;
  c.projectHistory=project.projectHistory;
  c.titleAlias=typeof old.titleAlias==='string'?clean(old.titleAlias):clean(incoming.titleAlias);
  c.titleHistory=unique(history(old.titleHistory),old.title,history(incoming.titleHistory),incoming.title,clean(incoming.titleAlias)).filter(s=>s!==c.title&&s!==c.titleAlias);
  if(!c.titleHistory.length)delete c.titleHistory;
  if(!c.titleAlias&&old.titleAlias===undefined&&incoming.titleAlias===undefined)delete c.titleAlias;
  if(!stamp(c)&&relation===0&&incoming.title===old.title&&stamp(incoming))c.archiveStamp=stamp(incoming);
  const pics=new Map((old.pictures||[]).map(p=>[p.id,p]));
  let added=false;
  for(const p of incoming.pictures||[]){
   if(!pics.has(p.id)||(!pics.get(p.id).blob&&p.blob)){pics.set(p.id,p);added=true}
  }
  c.pictures=[...pics.values()];
  if(preferred===old&&!added&&old.pictures&&['projectId','projectName','projectAlias','titleAlias','archiveStamp'].every(k=>(c[k]||'')===(old[k]||''))&&JSON.stringify(c.titleHistory)===JSON.stringify(old.titleHistory))return old;
  return c;
 }
 function catalog(rows,incoming){
  const records=new Map();
  for(const c of [...rows,...incoming]){
   if(!c.projectId)continue;
   const record=records.get(c.projectId)||{alias:'',name:'',names:[],date:0};
   if(!record.aliasSet&&typeof c.projectAlias==='string'){record.alias=clean(c.projectAlias);record.aliasSet=true}
   const name=clean(c.projectName),date=Number(c.projectStamp)||stamp(c);
   if(name&&(!record.name||date>record.date)){record.name=name;record.date=date}
   record.names=unique(record.names,history(c.projectHistory),name,clean(c.projectAlias));
   records.set(c.projectId,record);
  }
  return records;
 }
 function combine(existing,batch){
  const result=new Map(existing),changes=new Map(),renames=new Set();
  const projects=catalog(existing.values(),batch);
  for(const next of batch){
   const old=result.get(next.id);
   const c=merge(old,next);
   if(old&&old.title!==next.title&&(c.title!==old.title||(!history(old.titleHistory).includes(next.title)&&next.title!==old.titleAlias)))renames.add(c.id);
   result.set(c.id,c);
  }
  for(let c of result.values()){
   const p=projects.get(c.projectId);
   if(p){
    const other=p.names.filter(n=>n!==p.name&&n!==p.alias);
    if(p.name!==clean(c.projectName)||p.alias!==clean(c.projectAlias)||p.date!==(c.projectStamp||stamp(c))&&p.name||JSON.stringify(other)!==JSON.stringify(history(c.projectHistory))){
     c={...c,projectAlias:p.aliasSet?p.alias:undefined,projectName:p.name,projectHistory:other,projectStamp:p.date};
    }
   }
   if(c!==existing.get(c.id))changes.set(c.id,c);
  }
  return {changes,renames};
 }
 return {display,search,history,combine};
})();
if(typeof module!=='undefined')module.exports=Naming;
