'use strict';
// Interpret only a small data/geometry language. Never execute archive JavaScript.
const Widgets=(()=>{
let serial=0;
function reject(){throw Error('unsupported widget')}
function parse(raw){
 let pos=0,nodes=0;
 const roots=[],stack=[{children:roots}],state=Object.create(null);
 function expression(s){
  if(s.length>12000)reject();
  return acorn.parseExpressionAt('('+s+')',0,{ecmaVersion:2020});
 }
 function bracket(){
  const start=++pos;let level=1,quote='';
  while(pos<raw.length){
   const ch=raw[pos++];
   if(quote){if(ch==='\\')pos++;else if(ch===quote)quote='';continue}
   if('"\'`'.includes(ch))quote=ch;
   else if(ch==='{')level++;
   else if(ch==='}'&&!--level)return raw.slice(start,pos-1);
  }
  reject();
 }
 const skip=()=>{while(/\s/.test(raw[pos]||''))pos++};
 function name(){const m=/^[\w:-]+/.exec(raw.slice(pos));if(!m)reject();pos+=m[0].length;return m[0]}
 while(pos<raw.length){
  if(++nodes>2500||stack.length>50)reject();
  const parent=stack.at(-1),node={children:[],attrs:[]};
  if(raw[pos]==='{'){
   const s=bracket().trim();
   if(s.startsWith('@body')){
    const m=/^@body\s+const\s*\[\s*(\w+)\s*,\s*(\w+)\s*\]\s*=\s*DIL\.useState\(\s*(-?[\d.]+)\s*\)/.exec(s);
    if(!m)reject();state[m[1]]=Number(m[3]);continue;
   }
   if(s.startsWith('/')){if(stack.length<2||stack.pop().tag!==s.slice(1))reject();continue}
   if(s.startsWith('#each ')){
    const m=/^#each\s+([\s\S]+)\s+as\s+(\w+)(?:\s*,\s*(\w+))?$/.exec(s);if(!m)reject();
    node.tag='each';node.expr=expression(m[1]);node.item=m[2];node.index=m[3];stack.push(node);
   }else if(s.startsWith('#if ')){node.tag='if';node.expr=expression(s.slice(4));stack.push(node)}
   else {node.tag='value';node.expr=expression(s)}
  }else if(raw[pos]==='<'){
   pos++;
   if(raw[pos]==='/'){
    pos++;if(stack.length<2||stack.pop().tag!==name())reject();skip();if(raw[pos++]!=='>')reject();continue;
   }
   node.tag=name();skip();
   while(pos<raw.length&&!['>','/'].includes(raw[pos])){
    const key=name();skip();let val=true;
    if(raw[pos]==='='){
     pos++;skip();
     if(raw[pos]==='{'){const s=bracket();val=/^on[A-Z]/.test(key)?null:expression(s)}
     else{
      const q=raw[pos++];if(q!=='"'&&q!=="'")reject();
      const end=raw.indexOf(q,pos);if(end<0)reject();val=raw.slice(pos,end).replaceAll('\\\\','\\');pos=end+1;
     }
    }
    node.attrs.push([key,val]);skip();
   }
   if(raw[pos]==='/')pos++;else stack.push(node);
   if(raw[pos++]!=='>')reject();
  }else{
   const start=pos;while(pos<raw.length&&raw[pos]!=='<'&&raw[pos]!=='{')pos++;
   node.tag='plain';node.text=raw.slice(start,pos).trim();if(!node.text)continue;
  }
  parent.children.push(node);
 }
 if(stack.length!==1)reject();return {roots,state};
}
function interpreter(){
 let budget=90000;
 function check(v){
  if(typeof v==='string'&&(v.length>40000||(budget-=v.length/40)<0))reject();
  return v;
 }
 function calc(n,s){
  if(--budget<0)reject();
  const get=x=>calc(x,s);
  switch(n.type){
   case 'Literal':if(n.regex||n.bigint)reject();return n.value;
   case 'Identifier':if(!Object.hasOwn(s,n.name))reject();return s[n.name];
   case 'ArrayExpression':return n.elements.map(get);
   case 'ObjectExpression':{
    const o=Object.create(null);
    for(const p of n.properties){if(p.type!=='Property'||p.computed||p.kind!=='init')reject();o[p.key.name??p.key.value]=get(p.value)}return o;
   }
   case 'MemberExpression':{
    if(n.object.name==='Math'&&['PI','E'].includes(n.property.name))return Math[n.property.name];
    const o=get(n.object),k=n.computed?get(n.property):n.property.name;
    if(o==null||!Object.hasOwn(o,k))reject();return o[k];
   }
   case 'UnaryExpression':if(n.operator==='-')return -get(n.argument);if(n.operator==='!')return !get(n.argument);if(n.operator==='+')return +get(n.argument);reject();
   case 'ConditionalExpression':return get(n.test)?get(n.consequent):get(n.alternate);
   case 'TemplateLiteral':{
    let r=n.quasis[0].value.cooked;for(let i=0;i<n.expressions.length;i++)r=check(r+get(n.expressions[i])+n.quasis[i+1].value.cooked);return r;
   }
   case 'LogicalExpression':case 'BinaryExpression':{
    const a=get(n.left),b=get(n.right);
    switch(n.operator){
     case '+':return check(a+b);case '-':return a-b;case '*':return a*b;case '/':return a/b;case '%':return a%b;case '**':return a**b;
     case '>':return a>b;case '<':return a<b;case '>=':return a>=b;case '<=':return a<=b;
     case '===':case '==':return a===b;case '!==':case '!=':return a!==b;case '&&':return a&&b;case '||':return a||b;
    }reject();
   }
   case 'CallExpression':{
    const f=n.callee,k=f.property?.name;if(f.type!=='MemberExpression'||f.computed)reject();
    if(f.object.name==='Math'&&['sqrt','log','exp','abs','max','min','round','sin','cos','tan','pow','floor','ceil'].includes(k))return Math[k](...n.arguments.map(get));
    if(f.object.name==='Array'&&k==='from'){
     const length=get(n.arguments[0]).length,fn=n.arguments[1];
     if(!Number.isInteger(length)||length>600||length<0||fn?.type!=='ArrowFunctionExpression')reject();
     return Array.from({length},(_,i)=>{
      const local={...s,[fn.params[0]?.name]:undefined,[fn.params[1]?.name]:i};
      if(fn.body.type!=='BlockStatement')return calc(fn.body,local);
      for(const b of fn.body.body){
       if(b.type==='ReturnStatement')return calc(b.argument,local);
       if(b.type!=='VariableDeclaration')reject();
       for(const v of b.declarations)local[v.id.name]=calc(v.init,local);
      }reject();
     });
    }
    const obj=get(f.object),arg=n.arguments.length?get(n.arguments[0]):undefined;
    if(k==='toFixed'&&typeof obj==='number'&&arg>=0&&arg<=12)return obj.toFixed(arg);
    if(k==='join'&&Array.isArray(obj)&&typeof arg==='string'&&arg.length<10&&obj.every(x=>typeof x==='string'||typeof x==='number'))return check(obj.join(arg));
   }
  }
  reject();
 }
 return calc;
}
const svgTags=new Set('svg path g rect line circle ellipse text defs clipPath polygon polyline tspan marker'.split(' '));
const svgKeys=new Set('viewBox id clipPath x y x1 y1 x2 y2 cx cy r rx ry width height d opacity fill fillOpacity stroke strokeWidth strokeDasharray strokeLinecap strokeLinejoin strokeOpacity textAnchor fontSize fontWeight dominantBaseline transform points'.split(' '));
function render(parent,raw){
 const {roots,state}=parse(raw),prefix='w'+(++serial)+'-';
 const frame=el('div',parent,null,'widget'),content=el('div',frame),controls=el('div',frame);
 function paint(first){
  const calc=interpreter();let count=0;
  content.replaceChildren();
  function draw(nodes,out,scope,svg=false){
   for(const n of nodes){
    if(++count>3500)reject();
    const tag=n.tag,sub=(dest,sc=scope,isSvg=svg)=>draw(n.children,dest,sc,isSvg);
    if(tag==='plain'||tag==='value'){out.append(tag==='plain'?n.text:String(calc(n.expr,scope)));continue}
    if(tag==='each'){
     const rows=calc(n.expr,scope);if(!Array.isArray(rows))reject();
     rows.forEach((v,i)=>sub(out,{...scope,[n.item]:v,...(n.index?{[n.index]:i}:{})}));continue;
    }
    if(tag==='if'){if(calc(n.expr,scope))sub(out);continue}
    const attrs=Object.create(null);
    for(const [k,v] of n.attrs)if(v!=null)attrs[k]=typeof v==='object'?calc(v,scope):v;
    if(tag==='svg'||svg){
     if(!svgTags.has(tag))reject();
     const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
     for(let [k,v] of Object.entries(attrs)){
      if(!svgKeys.has(k))continue;v=String(v);
      if(k==='id')v=prefix+v;
      if(k==='clipPath'){if(!/^url\(#[\w-]+\)$/.test(v))continue;v=v.replace('#','#'+prefix)}
      if((k==='fill'||k==='stroke')&&!/^(?:#[\da-f]{3,8}|[a-z]+)$/i.test(v))continue;
      e.setAttribute(k==='viewBox'?k:k.replace(/[A-Z]/g,x=>'-'+x.toLowerCase()),v);
     }
     out.append(e);sub(e,scope,true);continue;
    }
    if(tag==='slider'){
     if(!first)continue;
     const key=n.attrs.find(([k])=>k==='value')?.[1]?.name;
     if(!Object.hasOwn(state,key))reject();
     const label=el('label',controls,key+'  '),input=el('input',label),value=el('output',label,state[key]);
     input.type='range';for(const k of ['min','max','step','value'])input[k]=attrs[k];
     input.oninput=()=>{state[key]=+input.value;value.textContent=input.value;try{paint(false)}catch{content.textContent='此参数无法绘制，请调整滑块。'}};
     continue;
    }
    if(tag==='math'){
     const e=el('span',out,null,attrs.block?'display formula':'formula');
     try{katex.render(String(attrs.value),e,{output:'mathml',displayMode:!!attrs.block,trust:false,maxExpand:500,maxSize:12,throwOnError:true})}catch{e.textContent=attrs.value}continue;
    }
    if(tag==='divider'){el('hr',out);continue}
    if(!['box','row','grid','grid-item','text','label','card','badge','title','caption','spacer','list','list-item','icon','blockquote','col'].includes(tag))reject();
    const e=el('div',out,null,'w-'+tag),s=e.style;
    if(tag==='grid')s.gridTemplateColumns='repeat('+Math.max(1,Math.min(8,Number(attrs.columns)||2))+',minmax(0,1fr))';
    if(attrs.flex)s.flex='1';
    if(attrs.align==='center')s.alignItems='center';
    if(attrs.justify==='between')s.justifyContent='space-between';
    if(attrs.weight)s.fontWeight='600';
    for(const k of ['width','height'])if(/^\d+(?:\.\d+)?(?:px|%)?$/.test(String(attrs[k])))s[k]=isNaN(+attrs[k])?attrs[k]:attrs[k]+'px';
    for(const k of ['color','background'])if(/^#[a-f0-9]{3,8}$/i.test(attrs[k]))s[k]=attrs[k];
    if(attrs.radius==='full')s.borderRadius='100px';
    if(attrs.gap!=null)s.gap=Math.min(24,Number(attrs.gap)*4)+'px';
    sub(e);
   }
  }
  draw(roots,content,state);
 }
 try{paint(true)}catch(err){frame.remove();throw err}
}
function protect(body,save){
 const lines=body.split('\n'),out=[];let fence=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(/^\s*```/.test(line))fence=!fence;
  if(fence||!/^\s*(?:\{@body\b|<(?:card|box|svg|grid|row|list|badge|caption|text)\b)/.test(line)){out.push(line);continue}
  let j=i;while(j<lines.length&&/^\s*\{@body\b/.test(lines[j]))j++;
  const tag=lines[j]?.match(/^\s*<([\w-]+)\b/)?.[1];
  if(!tag||!/^[-a-zA-Z0-9]+$/.test(tag)){out.push(line);continue}
  let end=j;
  while(end<lines.length&&end-j<600&&!new RegExp('^'+(lines[j].match(/^\s*/)[0])+'</'+tag+'>\\s*$').test(lines[end])&&!(end===j&&(lines[j].trim().endsWith('</'+tag+'>')||lines[j].trim().endsWith('/>'))))end++;
  if(end>=lines.length||end-j>=600){out.push(line);continue}
  out.push(save(lines.slice(i,end+1).join('\n')));i=end;
 }
 return out.join('\n');
}
return {render,protect};
})();
