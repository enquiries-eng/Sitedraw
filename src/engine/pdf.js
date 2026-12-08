// A small vector PDF writer for drawing sheets. Uses the built-in Helvetica fonts,
// so nothing is embedded and files stay small. Paper millimetres in, PDF points out.

import {HELVETICA,HELVETICA_BOLD} from './helvetica.js';

const PT=72/25.4;
const n=v=>(Math.round(v*1000)/1000).toString();

// Unicode -> WinAnsi byte, for the few characters drawings use.
const WIN={};
{const dec=new TextDecoder('windows-1252');for(let c=32;c<256;c++){const ch=dec.decode(new Uint8Array([c]));if(ch.length===1)WIN[ch]=c;}}
const SUBST={'≈':'~','–':'-','—':'-','’':"'",'‘':"'",'“':'"','”':'"','×':'x'};
export function winAnsi(text){
  const out=[];
  for(const ch of text){const c=WIN[ch]??WIN[SUBST[ch]]??63;out.push(c);}
  return out;
}
export function textWidth(text,size,bold=false){
  const t=bold?HELVETICA_BOLD:HELVETICA;
  return winAnsi(text).reduce((s,c)=>s+(t[c-32]??556),0)*size/1000;
}
const pdfString=codes=>'('+codes.map(c=>c===40||c===41||c===92?'\\'+String.fromCharCode(c):c<32||c>126?'\\'+c.toString(8).padStart(3,'0'):String.fromCharCode(c)).join('')+')';

function arcPath(cx,cy,r,a0,a1){
  let start=a0*Math.PI/180,end=a1*Math.PI/180;
  while(end<=start)end+=Math.PI*2;
  const segs=Math.ceil((end-start)/(Math.PI/2)),step=(end-start)/segs,ops=[];
  const k=4/3*Math.tan(step/4);
  ops.push(`${n(cx+r*Math.cos(start))} ${n(cy+r*Math.sin(start))} m`);
  for(let i=0;i<segs;i++){
    const t0=start+i*step,t1=t0+step;
    const p0={x:cx+r*Math.cos(t0),y:cy+r*Math.sin(t0)},p3={x:cx+r*Math.cos(t1),y:cy+r*Math.sin(t1)};
    const p1={x:p0.x-k*r*Math.sin(t0),y:p0.y+k*r*Math.cos(t0)},p2={x:p3.x+k*r*Math.sin(t1),y:p3.y-k*r*Math.cos(t1)};
    ops.push(`${n(p1.x)} ${n(p1.y)} ${n(p2.x)} ${n(p2.y)} ${n(p3.x)} ${n(p3.y)} c`);
  }
  return ops;
}

function pageContent(items){
  const ops=['1 j 1 J'];
  const P=v=>v*PT;
  const strokeStyle=it=>{
    ops.push(`${n(Math.max(0.05,it.lw)*PT)} w`,`${n(it.stroke??0)} G`);
    ops.push(it.dash?`[${it.dash.map(d=>n(d*PT)).join(' ')}] 0 d`:'[] 0 d');
  };
  for(const it of items){
    if(it.kind==='poly'){
      strokeStyle(it);
      const ring=pts=>{const r=pts.map((p,i)=>`${n(P(p.x))} ${n(P(p.y))} ${i?'l':'m'}`);if(it.closed)r.push('h');return r;};
      const path=[...ring(it.pts),...(it.holes||[]).flatMap(ring)];
      if(it.fill!=null&&it.closed){ops.push(`${n(it.fill)} g`,...path,it.lw>0?'B*':'f*');}
      else ops.push(...path,'S');
    }else if(it.kind==='line'){
      strokeStyle(it);
      ops.push(`${n(P(it.a.x))} ${n(P(it.a.y))} m ${n(P(it.b.x))} ${n(P(it.b.y))} l S`);
    }else if(it.kind==='arc'){
      strokeStyle(it);
      ops.push(...arcPath(P(it.c.x),P(it.c.y),P(it.r),it.a0,it.a1),'S');
    }else if(it.kind==='circle'){
      strokeStyle(it);
      const path=arcPath(P(it.c.x),P(it.c.y),P(it.r),0,360);path.push('h');
      if(it.fill!=null)ops.push(`${n(it.fill)} g`,...path,'B');else ops.push(...path,'S');
    }else if(it.kind==='text'){
      const size=it.size*PT,w=textWidth(it.text,size,it.bold);
      const dx=it.align==='center'?-w/2:it.align==='right'?-w:0;
      const dy=it.valign==='middle'?-0.35*size:it.valign==='top'?-0.72*size:0;
      const r=(it.rot||0)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
      const x=P(it.p.x)+dx*c-dy*s,y=P(it.p.y)+dx*s+dy*c;
      ops.push(`${n(it.fill??0)} g BT /${it.bold?'F2':'F1'} ${n(size)} Tf ${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${n(x)} ${n(y)} Tm ${pdfString(winAnsi(it.text))} Tj ET`);
    }
  }
  return ops.join('\n');
}

// sheets: [{size:{w,h}, items: Drawing}] -> Uint8Array
export function sheetsToPDF(sheets,meta={}){
  const objs=[];
  const add=s=>{objs.push(s);return objs.length;};
  const catalog=add(null),pages=add(null);
  const f1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids=[];
  for(const sheet of sheets){
    const content=pageContent(sheet.items.items);
    const stream=add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${n(sheet.size.w*PT)} ${n(sheet.size.h*PT)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${stream} 0 R >>`));
  }
  objs[catalog-1]=`<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages-1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  const info=add(`<< /Title ${pdfString(winAnsi(meta.title||'Drawings'))} /Creator (SiteDraw) /Producer (SiteDraw) >>`);
  let out='%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets=[];
  objs.forEach((o,i)=>{offsets.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`;});
  const xref=out.length;
  out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('');
  out+=`trailer\n<< /Size ${objs.length+1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes=new Uint8Array(out.length);
  for(let i=0;i<out.length;i++)bytes[i]=out.charCodeAt(i)&255;
  return bytes;
}
