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
async function main(){
 await assert.rejects(Core.read(new File(['bad'],'bad.zip')));
 if(process.argv[2]){
  const chats=await Core.read(new File([require('fs').readFileSync(process.argv[2])],'archive.zip'));
  const data=chats.map(c=>[c,c.versions[0]]);
  console.log({chats:chats.length,messages:data.reduce((s,[c,v])=>s+v.length,0),links:Core.forest(chats).size,multi:chats.filter(c=>c.versions.length>1).length,full:Core.markdown(data,false).length,dedup:Core.markdown(data,true).length});
 }
 console.log('OK');
}
main().catch(e=>{console.error(e);process.exitCode=1});
