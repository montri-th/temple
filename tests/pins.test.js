import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MAX_PINS, PIN_MIN_ZOOM, separatePins, isSourceVisible} from '../js/pins.js';

const desktop={left:12,right:1012,top:78,bottom:658};
const repeated=(count,x=512,y=368)=>Array.from({length:count},(_,i)=>({id:`pos-${String(i).padStart(4,'0')}`,x,y}));
const markBox=p=>({left:p.x-p.spacing/2,right:p.x+p.spacing/2,top:p.y-p.spacing/2,bottom:p.y+p.spacing/2});
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
function assertEveryPinPresent(input,output){
 assert.equal(output.length,input.length,'no visible listing may disappear or become an aggregate');
 assert.deepEqual(output.map(p=>p.id).sort(),input.map(p=>p.id).sort());
 assert.equal(new Set(output.map(p=>p.id)).size,input.length);
}
function assertLocalSlots(pins,bounds,maxOffset){
 for(const pin of pins){
  const box=markBox(pin);
  assert.ok(box.left>=bounds.left-1e-8&&box.right<=bounds.right+1e-8);
  assert.ok(box.top>=bounds.top-1e-8&&box.bottom<=bounds.bottom+1e-8);
  assert.ok(Math.hypot(pin.x-pin.anchorX,pin.y-pin.anchorY)<=maxOffset+1e-8,`${pin.id} must stay near its own source anchor`);
  for(const obstacle of bounds.exclusions||[])assert.equal(overlaps(box,obstacle),false);
 }
 for(let i=0;i<pins.length;i++)for(let j=i+1;j<pins.length;j++){
  const pitch=Math.min(pins[i].spacing,pins[j].spacing);
  assert.ok(Math.abs(pins[i].x-pins[j].x)+1e-8>=pitch||Math.abs(pins[i].y-pins[j].y)+1e-8>=pitch,
   `${pins[i].id} and ${pins[j].id} must remain separate local slots`);
 }
}

test('55 co-located points retain separate identities within a local source-distance cap',()=>{
 const input=repeated(55),output=separatePins(input,desktop,8,{maxOffset:36,minSpacing:.5});
 assertEveryPinPresent(input,output);
 assertLocalSlots(output,desktop,36);
 assert.ok(output.every(p=>p.anchorX===512&&p.anchorY===368));
});

test('dense corner and narrow layouts reduce pitch without spreading across the viewport',()=>{
 const bounds={left:10,right:434,top:10,bottom:300,exclusions:[{left:180,right:190,top:150,bottom:250}]};
 for(const input of [repeated(562,200,220),repeated(55,11,11)]){
  const output=separatePins(input,bounds,8,{maxOffset:24,minSpacing:.125});
  assertEveryPinPresent(input,output);
  assertLocalSlots(output,bounds,24);
  assert.ok(output.every(p=>p.spacing<8));
 }
});

test('placement is deterministic and leaves frozen geographic evidence untouched',()=>{
 const input=Object.freeze(repeated(30,200,200).map(p=>Object.freeze({...p,longitude:100.54321,latitude:13.75432,geometryRole:'host_representative'})));
 const before=JSON.stringify(input),options={maxOffset:24,minSpacing:.5};
 const output=separatePins(input,desktop,8,options);
 assert.deepEqual(separatePins(input,desktop,8,options),output);
 assert.deepEqual(separatePins([...input].reverse(),desktop,8,options),output);
 assert.equal(JSON.stringify(input),before);
 for(const pin of output){assert.equal(pin.anchorX,200);assert.equal(pin.anchorY,200);assert.equal(pin.longitude,100.54321);assert.equal(pin.latitude,13.75432);assert.equal(pin.geometryRole,'host_representative');}
 assertEveryPinPresent(input,output);assertLocalSlots(output,desktop,24);
});

test('source anchors behind panels, UI or outside the usable map are not pulled into view',()=>{
 const bounds={left:5,right:995,top:5,bottom:400,exclusions:[{left:5,right:300,top:5,bottom:70}]};
 const source=[{id:'visible',x:400,y:200},{id:'under-chart',x:400,y:600},{id:'under-toolbar',x:100,y:40},{id:'off-map',x:-50,y:200}];
 const before=JSON.stringify(source),visible=source.filter(point=>isSourceVisible(point,bounds));
 assert.deepEqual(visible.map(p=>p.id),['visible']);
 const output=separatePins(visible,bounds,8,{maxOffset:24});
 assert.deepEqual(output.map(p=>p.id),['visible']);assert.equal(output[0].x,400);assert.equal(output[0].y,200);
 assert.equal(JSON.stringify(source),before);
 assert.throws(()=>separatePins([source[1]],bounds,8,{maxOffset:24,minSpacing:.5}),/too small for individual pins/);
});


test('pins: street level only, a ceiling on HTML pins, and a hollow pin for a point the register has not checked', () => {
  assert.equal(PIN_MIN_ZOOM, 14);
  assert.equal(MAX_PINS, 450);
  const src = readFileSync(new URL('../js/pins.js', import.meta.url), 'utf8');
  assert.match(src, /`store-pin\$\{row\.selectedPoint \? '' : ' is-unverified'\}`/, 'the pin of an unchecked point carries the class the stylesheet draws hollow');
  assert.doesNotMatch(src, /logo/i, 'no brand marks in this dataset');
});
