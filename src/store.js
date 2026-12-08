// Projects and photos are kept on the device in IndexedDB, so the app works offline on site.

const DB='sitedraw',VERSION=1;
let dbp=null;
function db(){
  if(!dbp)dbp=new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,VERSION);
    req.onupgradeneeded=()=>{const d=req.result;if(!d.objectStoreNames.contains('projects'))d.createObjectStore('projects',{keyPath:'id'});if(!d.objectStoreNames.contains('photos'))d.createObjectStore('photos');};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  return dbp;
}
async function tx(store,mode,fn){
  const d=await db();
  return new Promise((resolve,reject)=>{
    const t=d.transaction(store,mode),s=t.objectStore(store);let out;
    Promise.resolve(fn(s)).then(r=>{out=r;});
    t.oncomplete=()=>resolve(out?.result??out);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
  });
}
export const listProjects=async()=>{const all=await tx('projects','readonly',s=>s.getAll());return all.sort((a,b)=>b.updated-a.updated);};
export const getProject=id=>tx('projects','readonly',s=>s.get(id));
export const putProject=p=>tx('projects','readwrite',s=>s.put(JSON.parse(JSON.stringify(p))));
export const deleteProject=async p=>{for(const ph of p.photos||[])await deletePhoto(ph.id);return tx('projects','readwrite',s=>s.delete(p.id));};
export const putPhoto=(id,blob)=>tx('photos','readwrite',s=>s.put(blob,id));
export const getPhoto=id=>tx('photos','readonly',s=>s.get(id));
export const deletePhoto=id=>tx('photos','readwrite',s=>s.delete(id));

// Ask the browser not to clear our storage when space runs low.
export async function persist(){try{if(navigator.storage?.persist)await navigator.storage.persist();}catch{}}
