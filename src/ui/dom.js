// Tiny DOM helpers.

export function h(tag,attrs={},...children){
  const el=tag==='svg'||tag==='path'||tag==='g'||tag==='circle'||tag==='line'||tag==='text'||tag==='rect'||tag==='polygon'||tag==='polyline'
    ?document.createElementNS('http://www.w3.org/2000/svg',tag):document.createElement(tag);
  for(const [k,v] of Object.entries(attrs||{})){
    if(v==null||v===false)continue;
    if(k.startsWith('on')&&typeof v==='function')el.addEventListener(k.slice(2).toLowerCase(),v);
    else if(k==='class')el.setAttribute('class',v);
    else if(k==='style'&&typeof v==='object')Object.assign(el.style,v);
    else if(k==='html')el.innerHTML=v;
    else if(k==='value'&&'value' in el)el.value=v;
    else if(k==='checked'||k==='disabled'||k==='selected'||k==='hidden')el[k]=!!v;
    else el.setAttribute(k,v===true?'':v);
  }
  append(el,children);
  return el;
}
function append(el,children){
  for(const c of children.flat(Infinity)){
    if(c==null||c===false)continue;
    el.append(c instanceof Node?c:document.createTextNode(String(c)));
  }
}

export function field(label,input,hint){
  return h('label',{class:'field'},h('span',{class:'field-label'},label),input,hint?h('span',{class:'hint'},hint):null);
}

export function numberInput(value,onChange,o={}){
  const input=h('input',{type:'text',inputmode:'decimal',class:'num'+(o.measure?' measure':''),value:value??'',placeholder:o.placeholder||'',autocomplete:'off',enterkeyhint:'next','aria-label':o.label||null});
  const commit=()=>{
    const raw=input.value.trim().replace(/,/g,'');
    if(raw===''){onChange(null);return;}
    // Whole numbers are millimetres; decimals under 50, or a value ending in "m", are metres (3.45 -> 3450).
    let v=parseFloat(raw);
    if(!isFinite(v))return;
    const metres=/m$/i.test(raw)&&!/mm$/i.test(raw)||(/\./.test(raw)&&v<50);
    if(metres&&!o.plain)v=v*1000;
    v=Math.round(v*10)/10;
    input.value=String(v);
    onChange(v);
  };
  input.addEventListener('change',commit);
  input.addEventListener('keydown',e=>{if(e.key==='Enter'){commit();input.blur();o.onEnter?.();}});
  return input;
}

export function select(value,options,onChange,attrs={}){
  return h('select',{...attrs,onchange:e=>onChange(e.target.value)},options.map(([v,l])=>h('option',{value:v,selected:String(v)===String(value)},l)));
}

export function toggle(label,checked,onChange){
  return h('label',{class:'toggle'},h('input',{type:'checkbox',checked,onchange:e=>onChange(e.target.checked)}),h('span',{},label));
}

let toastTimer;
export function toast(text,kind=''){
  let el=document.getElementById('toast');
  if(!el){el=h('div',{id:'toast',role:'status'});document.body.append(el);}
  el.className='toast show '+kind;el.textContent=text;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='toast',2800);
}

export function modal(title,body,actions=[]){
  return new Promise(resolve=>{
    const close=v=>{dlg.close();dlg.remove();resolve(v);};
    const dlg=h('dialog',{class:'modal'},
      h('form',{method:'dialog',onsubmit:e=>{e.preventDefault();}},
        h('h2',{},title),
        h('div',{class:'modal-body'},body),
        h('div',{class:'modal-actions'},actions.map(a=>h('button',{type:'button',class:'btn '+(a.kind||''),onclick:()=>close(typeof a.value==='function'?a.value():a.value)},a.label)))));
    dlg.addEventListener('cancel',e=>{e.preventDefault();close(null);});
    document.body.append(dlg);dlg.showModal();
  });
}

export async function confirmBox(title,text,yes='Delete'){
  return await modal(title,h('p',{},text),[{label:'Cancel',value:false},{label:yes,value:true,kind:'danger'}]);
}

export const letter=i=>i<26?String.fromCharCode(65+i):String.fromCharCode(65+Math.floor(i/26)-1)+String.fromCharCode(65+i%26);
export const mm=v=>v==null?'':Math.round(v).toString();

// append / replaceChildren that skip null and false (for optional parts).
const clean=kids=>kids.flat(Infinity).filter(k=>k!=null&&k!==false);
export const put=(el,...kids)=>{el.append(...clean(kids));return el;};
export const fill=(el,...kids)=>{el.replaceChildren(...clean(kids));return el;};
