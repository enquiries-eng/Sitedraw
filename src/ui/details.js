import {h,field,numberInput,put,fill} from './dom.js';
import {setHeader,save} from '../app.js';
import {bluetoothAvailable,laserState,connectLaser,fakeReading} from '../laser.js';

export function renderDetails(body,p){
  const text=(label,key,placeholder='',hint)=>field(label,h('input',{value:p[key]||'',placeholder,onchange:e=>{p[key]=e.target.value;if(key==='name')setHeader(p.name,'#/');save();}}),hint);
  put(body,
    h('h2',{},'Title block'),
    h('div',{class:'form-grid'},
      text('Project name','name','e.g. 25 Birmingham Street'),
      text('Site address','address','Street, town, postcode'),
      text('Client','client'),
      text('Job number','jobNo','Used in drawing numbers'),
      text('Your name or practice','practice','Shown at the top of the title panel'),
      text('Surveyed by','surveyor'),
      text('Drawn by','drawnBy'),
      text('Checked by','checkedBy'),
      field('Survey date',h('input',{type:'date',value:p.surveyDate||'',onchange:e=>{p.surveyDate=e.target.value;save();}})),
      text('Revision','revision','-')),
    h('h2',{},'Site'),
    h('div',{class:'form-grid'},
      field('North direction (degrees)',numberInput(p.northAngle||0,v=>{p.northAngle=v||0;save();},{plain:true}),'0 = north is straight up the plan. Turn clockwise: 90 = north points right.'),
      field('Ground level (mm relative to ground floor FFL)',numberInput(p.settings.groundLevel??-150,v=>{p.settings.groundLevel=v??-150;save();},{plain:true}))),
    field('Notes',h('textarea',{rows:4,onchange:e=>{p.notes=e.target.value;save();}},p.notes||'')),
    h('h2',{},'Laser'),
    h('p',{},bluetoothAvailable()
      ?'Turn the laser\'s Bluetooth on, then use Connect laser at the top of the screen. Leica DISTO and Bosch GLM / PLR Bluetooth meters are supported. Readings go into the selected box, then the next empty one.'
      :'This browser can\'t use Bluetooth. Use Chrome on Android or a computer, or the Android app.'),
    h('p',{class:'hint'},'On Android phones with a time-of-flight (ToF) depth sensor, the app also shows a Phone ToF button at the top: aim the cross at a matt surface up to about 4 m away and tap Use reading. It is less precise than a laser, so use it for checks and hard-to-reach spots.'),
    h('p',{class:'hint'},'Any other laser with a "keyboard" (HID) mode works too: pair it with the phone like a keyboard, tap a box and press the laser\'s send button.'),
    h('div',{class:'row'},
      bluetoothAvailable()&&!laserState().connected?h('button',{class:'btn',onclick:connectLaser},'Connect laser'):null,
      h('button',{class:'btn ghost',title:'Sends a made-up reading of 3456 mm to check where readings go',onclick:()=>fakeReading(3456)},'Test a reading')));
}
