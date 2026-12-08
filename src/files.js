// Saving and sharing files: a download in the browser, the share sheet in the Android app.

import {Capacitor} from '@capacitor/core';
import {Filesystem,Directory} from '@capacitor/filesystem';
import {Share} from '@capacitor/share';

export const isNative=()=>Capacitor.isNativePlatform();

function toBase64(bytes){
  let s='';const chunk=0x8000;
  for(let i=0;i<bytes.length;i+=chunk)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+chunk));
  return btoa(s);
}

// data: string or Uint8Array
export async function saveFile(name,data,mime){
  const bytes=typeof data==='string'?new TextEncoder().encode(data):data;
  if(isNative()){
    const res=await Filesystem.writeFile({path:name,data:toBase64(bytes),directory:Directory.Cache});
    await Share.share({title:name,url:res.uri,dialogTitle:'Save or send '+name});
    return;
  }
  const blob=new Blob([bytes],{type:mime});
  const file=new File([blob],name,{type:mime});
  if(navigator.canShare?.({files:[file]})&&matchMedia('(pointer: coarse)').matches){
    try{await navigator.share({files:[file],title:name});return;}catch(e){if(e.name==='AbortError')return;}
  }
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function pickFile(accept){
  return new Promise(resolve=>{
    const input=document.createElement('input');input.type='file';input.accept=accept;
    input.onchange=()=>resolve(input.files[0]||null);input.click();
  });
}

export function takePhoto(){
  return new Promise(resolve=>{
    const input=document.createElement('input');input.type='file';input.accept='image/*';input.capture='environment';
    input.onchange=()=>resolve(input.files[0]||null);input.click();
  });
}

// Shrink photos before storing so a survey with dozens of them stays small.
export async function shrinkImage(file,max=1600){
  const bmp=await createImageBitmap(file);
  const k=Math.min(1,max/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  return new Promise(r=>c.toBlob(r,'image/jpeg',0.82));
}

export const safeName=s=>(s||'survey').replace(/[^\p{L}\p{N} ._-]+/gu,' ').replace(/\s+/g,' ').trim()||'survey';
