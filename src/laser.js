// Bluetooth laser distance meters.
// Works in Chrome (Web Bluetooth) and in the Android app (native Bluetooth) through one plugin.
// Protocols below follow the makers' published/known Bluetooth LE services; test with your own
// meter before relying on it. Any meter set to "keyboard" mode also works: it types into the
// selected box like a keyboard.

import {BleClient} from '@capacitor-community/bluetooth-le';

const LEICA={service:'3ab10100-f831-4395-b29d-570977d5bf94',distance:'3ab10101-f831-4395-b29d-570977d5bf94',command:'3ab10109-f831-4395-b29d-570977d5bf94'};
const BOSCH={service:'02a6c0d0-0451-4000-b000-fb3210111989',data:'02a6c0d1-0451-4000-b000-fb3210111989'};

const listeners=new Set();
const state={connected:false,name:'',brand:'',deviceId:null,last:null,error:''};
export const laserState=()=>({...state});
export const onLaser=fn=>{listeners.add(fn);return ()=>listeners.delete(fn);};
const emit=type=>listeners.forEach(fn=>fn(type,{...state}));

export function bluetoothAvailable(){
  return typeof navigator!=='undefined'&&(!!navigator.bluetooth||!!window.Capacitor?.isNativePlatform?.());
}

let initialised=false;
export async function connectLaser(){
  state.error='';
  try{
    if(!initialised){await BleClient.initialize({androidNeverForLocation:true});initialised=true;}
    const device=await BleClient.requestDevice({optionalServices:[LEICA.service,BOSCH.service]});
    await BleClient.connect(device.deviceId,()=>{state.connected=false;emit('disconnected');});
    const services=(await BleClient.getServices(device.deviceId)).map(s=>s.uuid.toLowerCase());
    state.deviceId=device.deviceId;state.name=device.name||'Laser';
    if(services.includes(LEICA.service)){
      state.brand='Leica DISTO';
      await BleClient.startNotifications(device.deviceId,LEICA.service,LEICA.distance,v=>reading(v.getFloat32(0,true)*1000));
    }else if(services.includes(BOSCH.service)){
      state.brand='Bosch';
      await BleClient.startNotifications(device.deviceId,BOSCH.service,BOSCH.data,v=>{
        if(v.byteLength>=11&&v.getUint8(0)===0xc0&&v.getUint8(1)===0x55&&v.getUint8(2)===0x10&&v.getUint8(3)===0x06)reading(v.getFloat32(7,true)*1000);
      });
      // Ask the meter to send each measurement as it is taken.
      await BleClient.write(device.deviceId,BOSCH.service,BOSCH.data,new DataView(new Uint8Array([0xc0,0x55,0x02,0x01,0x00,0x1a]).buffer));
    }else{
      await BleClient.disconnect(device.deviceId);
      throw new Error('This device does not offer a laser measuring service SiteDraw knows. Try the meter\'s keyboard mode instead.');
    }
    state.connected=true;emit('connected');
  }catch(e){
    state.connected=false;
    state.error=e?.message?.includes('cancel')?'':(e?.message||String(e));
    emit('error');
  }
}

// Trigger a measurement from the app (Leica only; others are triggered on the meter).
export async function triggerLaser(){
  if(!state.connected||state.brand!=='Leica DISTO')return false;
  try{await BleClient.write(state.deviceId,LEICA.service,LEICA.command,new DataView(new TextEncoder().encode('g').buffer));return true;}catch{return false;}
}

export async function disconnectLaser(){
  if(state.deviceId)try{await BleClient.disconnect(state.deviceId);}catch{}
  state.connected=false;emit('disconnected');
}

function reading(mm){
  if(!(mm>0)||mm>300000)return;
  state.last=Math.round(mm);
  emit('reading');
}

// For testing without a meter (also used by the AR tape).
export function fakeReading(mm){reading(mm);}
