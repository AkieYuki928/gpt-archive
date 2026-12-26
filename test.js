'use strict';
const assert=require('node:assert/strict'),Core=require('./core.js');
const node=(id,parent,role='user')=>({parent,message:{id,author:{role},content:{content_type:'text',parts:[id]}}});
const base={id:'one',create_time:1,title:'a',current_node:'b',mapping:{a:node('a',null),b:node('b','a','assistant'),c:node('c','a','assistant')}};
const a=Core.parse(base),b=Core.parse({...base,id:'two',create_time:2,title:'b',current_node:'d',mapping:{...base.mapping,d:node('d','b')}});
assert.equal(a.versions.length,2);
assert.equal(Core.forest([b,a]).get(b.id).parent,a.id);
assert.equal(Core.prefix(a.versions[1],b.versions[0]),1);
assert.equal(Core.prefix([{id:'a',role:'user',body:'changed'}],a.versions[0]),0);
const rows=[a,b].map(c=>[c,c.versions[0]]);
assert(Core.markdown(rows,true).includes('前 2 条消息'));
assert(!Core.markdown(rows,false).includes('前 2 条消息'));
assert.throws(()=>Core.parse({...base,mapping:{b:node('b','b')}}));
const fs=require('node:fs'),vm=require('node:vm');
const math=vm.runInNewContext(fs.readFileSync(__dirname+'/katex.js','utf8')+';katex');
const sample=math.renderToString(String.raw`u_i=f\left(\frac{i}{n}\right)`,{output:'mathml'});
assert(sample.includes('<mfrac>')&&sample.includes('<msub>'));
async function main(){
 await assert.rejects(Core.read(new File(['bad'],'bad.zip')));
 if(process.argv[2]){
  const chats=await Core.read(new File([require('fs').readFileSync(process.argv[2])],'archive.zip'));
  const portable=require('./portable.js'),snapshot=portable.pack(chats);
  const restored=await portable.read(snapshot);
  assert(JSON.stringify(restored.map(c=>c.versions))===JSON.stringify(chats.map(c=>c.versions)));
  const images=cs=>cs.flatMap(c=>c.pictures.filter(p=>p.blob).map(p=>p.blob));
  const left=images(chats),right=images(restored);
  assert.equal(left.length,right.length);
  for(let i=0;i<left.length;i++)assert.deepEqual(await left[i].arrayBuffer(),await right[i].arrayBuffer());
  await assert.rejects(portable.read(snapshot.slice(0,-1)));
  const data=chats.map(c=>[c,c.versions[0]]);
  const pics=[...new Map(chats.flatMap(c=>(c.pictures||[]).map(p=>[p.id,p]))).values()];
  assert(pics.every(p=>p.blob?.size>0||p.error));
  console.log({images:pics.filter(p=>p.blob).length,unavailable:pics.filter(p=>!p.blob).length,chats:chats.length,messages:data.reduce((s,[c,v])=>s+v.length,0),links:Core.forest(chats).size,multi:chats.filter(c=>c.versions.length>1).length,full:Core.markdown(data,false).length,dedup:Core.markdown(data,true).length});
 }
 console.log('OK');
}
main().catch(e=>{console.error(e);process.exitCode=1});

const Projects=require('./projects.js');
const mainChat=Core.parse({...base,id:'root',conversation_template_id:'g-custom'});
const study=Core.parse({...base,id:'study',conversation_template_id:'g-p-lesson'});
const study2=Core.parse({...base,id:'study2',project_id:'g-p-lesson'});
const other=Core.parse({...base,id:'other',project:{id:'g-p-other',name:'Lesson'}});
const rows4=[mainChat,study,study2,other];
Projects.enrich(rows4,[[{id:'g-p-lesson',title:'Lesson'}]]);
const folders=Projects.groups(rows4);
assert.equal(folders.size,3);
assert.equal(folders.get('none').title,'主空间');
assert.equal(folders.get('id:g-p-lesson').title,'Lesson');
const edges=new Map([['study2',{parent:'study'}],['other',{parent:'study'}]]);
const layout=Projects.layout(rows4,edges,folders,'');
assert.equal(layout.parents.size,1);
assert.equal(layout.children.get('study')[0],study2);
assert.equal(layout.roots[0].members[0],mainChat);
assert.equal(Projects.layout(rows4,edges,folders,'none').roots.length,1);
assert.equal(Projects.key({}),'unknown');

const Names=require('./naming.js');
const old={...a,title:'Original',projectId:'A',projectName:'Alpha',pictures:[],updated:10,archiveStamp:11};
const later={...old,title:'Changed',projectName:'Beta',archiveStamp:12};
function merged(c,next){
 const result=Names.combine(new Map([[c.id,c]]),[next]);
 return result.changes.get(c.id)||c;
}
const renamed={...old,titleAlias:'My label',projectAlias:'Local project'};
const res=merged(renamed,later);
assert.equal(res.title,'Changed');
assert.equal(res.projectName,'Beta');
assert.equal(res.projectAlias,'Local project');
assert.equal(Names.display(res),'My label');
assert(Names.search(res,'original')&&Names.search(res,'changed'));
assert.equal(merged(later,old).title,'Changed');
assert.equal(merged(old,{...later,archiveStamp:11}).title,'Original');
assert.equal(merged({...res,titleAlias:'',projectAlias:''},renamed).titleAlias,'');
assert.equal(merged({...res,titleAlias:'',projectAlias:''},renamed).projectAlias,'');
assert.equal(merged(renamed,{...later,projectId:'B'}).projectAlias,undefined);
assert.equal(merged(old,{...later,updated:11,archiveStamp:0}).title,'Changed');
assert(!Names.combine(new Map([[res.id,res]]),[later]).changes.size);
assert.equal(Names.combine(new Map([[old.id,old]]),[{...old,id:'separate'}]).changes.size,1);
assert(Core.markdown([[{...res,exportProject:'Local project'},res.versions[0]]],false).includes('My label\n\n> 所属项目 · Local project'));
