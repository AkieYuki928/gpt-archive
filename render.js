'use strict';
// Only KaTeX constructs markup. All content supplied by an archive goes through text nodes.
function renderText(parent,body,q){
 const token=/(```[^\n]*\n[\s\S]*?```|`[^`\n]+`|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|(?<![\\$])\$(?!\s)[^\n$]+?(?<!\s)\$(?!\d)|<box\b[^>]*>[\s\S]*?<\/box>|<svg\b[^>]*>[\s\S]*?<\/svg>)/gi;
 const blocks=[];
 function text(target,s){
  if(!q){target.append(s);return}
  let start=0;
  for(const m of s.matchAll(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'))){
   target.append(s.slice(start,m.index));el('mark',target,m[0]);start=m.index+m[0].length;
  }
  target.append(s.slice(start));
 }
 function insert(target,raw){
  if(raw.startsWith('```')){el('code',el('pre',target),raw.slice(raw.indexOf('\n')+1,-3));return}
  if(raw.startsWith('`')){el('code',target,raw.slice(1,-1));return}
  if(/^\s*(<|\{@body)/.test(raw)){
   try{Widgets.render(target,raw);return}catch{}
   const details=el('details',target);el('summary',details,'交互图形 · 查看原始代码');el('pre',details,raw);return;
  }
  const block=raw.startsWith('\\[')||raw.startsWith('$$');
  const n=raw.startsWith('$')&&!block?1:2;
  const formula=el('span',target,null,block?'formula display':'formula');
  formula.title=raw;
  try{
   if(raw.length>20000)throw Error();
   katex.render(raw.slice(n,-n).trim(),formula,{displayMode:block,output:'mathml',throwOnError:true,trust:false,maxExpand:500,maxSize:12,strict:'ignore'});
  }catch{formula.textContent=raw;formula.classList.add('unparsed')}
 }
 function inline(target,s){
  for(const part of s.split(/(\u0000\d+\u0000|\*\*[^*]+\*\*)/)){
   if(part.startsWith('\u0000'))insert(target,blocks[+part.slice(1,-1)]);
   else if(part.startsWith('**')&&part.length>4&&part.endsWith('**'))inline(el('strong',target),part.slice(2,-2));
   else text(target,part.replace(/\\\|/g,'|'));
  }
 }
 const save=raw=>'\u0000'+(blocks.push(raw)-1)+'\u0000';
 const lines=Widgets.protect(body.replace(/\u0000/g,'').replace(/\r\n?/g,'\n'),save).replace(token,save).split('\n');
 const cells=s=>s.trim().replace(/^\||(?<!\\)\|$/g,'').split(/(?<!\\)\|/).map(x=>x.trim());
 for(let i=0;i<lines.length;i++){
  const line=lines[i],sep=cells(lines[i+1]||'');
  if(line.includes('|')&&sep.length===cells(line).length&&sep.every(x=>/^:?-{3,}:?$/.test(x))){
   const table=el('table',el('div',parent,null,'tablewrap'));
   function row(s,head){
    const tr=el('tr',table),values=cells(s);
    sep.forEach((spec,j)=>{
     const td=el(head?'th':'td',tr);
     td.style.textAlign=spec.endsWith(':')?(spec.startsWith(':')?'center':'right'):'left';
     inline(td,values[j]||'');
    });
   }
   row(line,true);i++;
   while(i+1<lines.length&&lines[i+1].includes('|'))row(lines[++i],false);
   continue;
  }
  const h=line.match(/^(#{1,6})\s+(.+)/);
  if(h)inline(el('div',parent,null,'heading'),h[2]);
  else if(/^\s*---+\s*$/.test(line))el('hr',parent);
  else {inline(parent,line.replace(/^[-*] /,'• '));if(i<lines.length-1)parent.append('\n')}
 }
}
const activeURLs=[];
function releasePictures(){while(activeURLs.length)URL.revokeObjectURL(activeURLs.pop())}
function picture(parent,item){
 const fig=el('figure',parent);
 if(!item.blob){el('small',fig,item.name+' · '+item.error);return}
 const url=URL.createObjectURL(item.blob);activeURLs.push(url);
 const img=el('img',fig);img.loading='lazy';img.alt=item.name;img.src=url;
 img.onclick=()=>{$('large').src=url;$('large').alt=item.name;$('viewer').showModal()};
 img.onerror=()=>el('small',fig,'图片无法解码');
 const a=el('a',fig,'保存原图 · '+item.name);a.href=url;a.download=item.name;
}
