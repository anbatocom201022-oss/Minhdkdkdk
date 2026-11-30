import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = id => document.getElementById(id);
const canvas=$('c'),movesEl=$('moves'),timeEl=$('time'),statusEl=$('status'),scrambleBtn=$('scrambleBtn'),resetBtn=$('resetBtn');

const COLORS={px:0xe74c3c,nx:0xf39c12,py:0xf7f9ff,ny:0xf5d000,pz:0x22c55e,nz:0x2f80ed};
const AXES=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
const MOVE_DURATION=145,CUBIE_SIZE=0.94,STICKER_SIZE=0.82;

let scene,camera,renderer,controls,raycaster,cubeGroup;
const cubies=[];
let GEO_BOX,GEO_STICKER,MAT_BLACK;const MAT_STICKER={};
let animating=false;const queue=[];
let scrambling=false,solvedFlag=false,resetPending=false;
let moveCount=0,timerRunning=false,timerStart=0,elapsed=0,timerId=null;
let drag=null;

function init(){
  scene=new THREE.Scene();
  const w=innerWidth,h=innerHeight;
  camera=new THREE.PerspectiveCamera(45,w/h,0.1,200); // Đổi FOV thành 45 cho rộng hơn
  
  // Tự động căn chỉnh khoảng cách Camera: Điện thoại lùi ra xa, máy tính để gần
  const dist = w < h ? 10.5 : 7.5;
  camera.position.set(4.1,4.0,5.3).normalize().multiplyScalar(dist);
  camera.lookAt(0,0,0);

  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setSize(w,h); // Bỏ chữ false ở đây để canvas tự khớp CSS

  scene.add(new THREE.AmbientLight(0xffffff,1.15));
  const k=new THREE.DirectionalLight(0xffffff,2.1);k.position.set(6,10,8);scene.add(k);
  const f=new THREE.DirectionalLight(0x9fc0ff,0.85);f.position.set(-9,-3,-7);scene.add(f);
  const r=new THREE.DirectionalLight(0xffffff,0.7);r.position.set(-7,6,-9);scene.add(r);
  
  cubeGroup=new THREE.Group();scene.add(cubeGroup);
  initAssets();buildCube();
  
  raycaster=new THREE.Raycaster();
  canvas.addEventListener('pointerdown',onPointerDown);
  addEventListener('pointermove',onPointerMove);
  addEventListener('pointerup',onPointerUp);
  addEventListener('pointercancel',onPointerUp);
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  
  controls=new OrbitControls(camera,canvas);
  controls.enableDamping=true;controls.dampingFactor=0.075;
  controls.enablePan=false;controls.minDistance=6.2;controls.maxDistance=20; // Tăng maxDistance để vuốt ra xa được
  controls.rotateSpeed=0.85;controls.zoomSpeed=0.8;
  
  addEventListener('resize',onResize);
  scrambleBtn.onclick=()=>{if(!animating&&!queue.length)scramble();};
  resetBtn.onclick=requestReset;
  animate();
}

function initAssets(){
  GEO_BOX=new THREE.BoxGeometry(CUBIE_SIZE,CUBIE_SIZE,CUBIE_SIZE);
  GEO_STICKER=new THREE.PlaneGeometry(STICKER_SIZE,STICKER_SIZE);
  MAT_BLACK=new THREE.MeshStandardMaterial({color:0x0c0d13,roughness:0.82,metalness:0.15});
  for(const k in COLORS){
    const c=new THREE.Color(COLORS[k]);
    MAT_STICKER[k]=new THREE.MeshStandardMaterial({color:c,roughness:0.34,metalness:0.06,emissive:c.clone().multiplyScalar(0.09)});
  }
}

const FACES=[
  {key:'px',ax:[1,0,0],rot:[0,Math.PI/2,0],pos:[CUBIE_SIZE/2+0.006,0,0]},
  {key:'nx',ax:[-1,0,0],rot:[0,-Math.PI/2,0],pos:[-CUBIE_SIZE/2-0.006,0,0]},
  {key:'py',ax:[0,1,0],rot:[-Math.PI/2,0,0],pos:[0,CUBIE_SIZE/2+0.006,0]},
  {key:'ny',ax:[0,-1,0],rot:[Math.PI/2,0,0],pos:[0,-CUBIE_SIZE/2-0.006,0]},
  {key:'pz',ax:[0,0,1],rot:[0,0,0],pos:[0,0,CUBIE_SIZE/2+0.006]},
  {key:'nz',ax:[0,0,-1],rot:[0,Math.PI,0],pos:[0,0,-CUBIE_SIZE/2-0.006]}
];

function buildCube(){
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    if(!x&&!y&&!z)continue;
    const g=new THREE.Group();g.position.set(x,y,z);
    g.add(new THREE.Mesh(GEO_BOX,MAT_BLACK));
    for(const f of FACES){
      const [ax,ay,az]=f.ax;
      const outer=(ax===1&&x===1)||(ax===-1&&x===-1)||(ay===1&&y===1)||(ay===-1&&y===-1)||(az===1&&z===1)||(az===-1&&z===-1);
      if(!outer)continue;
      const st=new THREE.Mesh(GEO_STICKER,MAT_STICKER[f.key]);
      st.position.set(...f.pos);st.rotation.set(...f.rot);
      st.userData.stickerColor=COLORS[f.key];
      g.add(st);
    }
    cubeGroup.add(g);
    cubies.push({group:g,home:new THREE.Vector3(x,y,z)});
  }
  cubeGroup.updateMatrixWorld(true);
}

function snapAxis(v){
  const ax=Math.abs(v.x),ay=Math.abs(v.y),az=Math.abs(v.z);
  if(ax>=ay&&ax>=az)return new THREE.Vector3(Math.sign(v.x)||1,0,0);
  if(ay>=az)return new THREE.Vector3(0,Math.sign(v.y)||1,0);
  return new THREE.Vector3(0,0,Math.sign(v.z)||1);
}
function axisKey(v){
  const ax=Math.abs(v.x),ay=Math.abs(v.y),az=Math.abs(v.z);
  if(ax>=ay&&ax>=az)return v.x>0?'1,0,0':'-1,0,0';
  if(ay>=az)return v.y>0?'0,1,0':'0,-1,0';
  return v.z>0?'0,0,1':'0,0,-1';
}
function screenOf(v){
  const rect=canvas.getBoundingClientRect();
  const p=v.clone().project(camera);
  return new THREE.Vector2((p.x*0.5+0.5)*rect.width,(-p.y*0.5+0.5)*rect.height);
}
function snapQuaternion(obj){
  const m=new THREE.Matrix4().makeRotationFromQuaternion(obj.quaternion);
  const e=m.elements;for(let i=0;i<12;i++)e[i]=Math.round(e[i]);
  obj.quaternion.setFromRotationMatrix(m);
}

function doMove(axis,layer,angle,count=true,duration=MOVE_DURATION){
  if(animating){queue.push({axis:axis.clone(),layer,angle,count,duration});return;}
  animating=true;
  const pivot=new THREE.Group();cubeGroup.add(pivot);
  const affected=cubies.filter(c=>Math.round(c.group.position.dot(axis))===layer);
  for(const c of affected)pivot.attach(c.group);
  const t0=performance.now();
  function step(now){
    const t=Math.min(1,(now-t0)/duration);
    const e=1-Math.pow(1-t,3);
    pivot.setRotationFromAxisAngle(axis,angle*e);
    if(t<1){requestAnimationFrame(step);return;}
    pivot.updateMatrixWorld(true);
    for(const c of affected){
      cubeGroup.attach(c.group);
      c.group.position.set(Math.round(c.group.position.x),Math.round(c.group.position.y),Math.round(c.group.position.z));
      snapQuaternion(c.group);c.group.updateMatrix();
    }
    cubeGroup.remove(pivot);animating=false;
    if(count){moveCount++;movesEl.textContent=moveCount;if(!timerRunning&&!solvedFlag)startTimer();}
    if(queue.length){const m=queue.shift();doMove(m.axis,m.layer,m.angle,m.count,m.duration);}
    else onIdle();
  }
  requestAnimationFrame(step);
}

function onIdle(){
  if(resetPending){doReset();return;}
  if(scrambling){
    scrambling=false;moveCount=0;movesEl.textContent='0';resetTimer();
    solvedFlag=false;setStatus('Sẵn sàng — kéo một mặt để xoay');setButtonsEnabled(true);
    return;
  }
  checkSolved();
}

function checkSolved(){
  if(solvedFlag)return;
  cubeGroup.updateMatrixWorld(true);
  const fc={};const tmp=new THREE.Vector3();
  for(const c of cubies)for(const ch of c.group.children){
    if(ch.userData.stickerColor===undefined)continue;
    tmp.set(0,0,1).transformDirection(ch.matrixWorld);
    const k=axisKey(tmp);
    (fc[k]=fc[k]||new Set()).add(ch.userData.stickerColor);
  }
  for(const k in fc)if(fc[k].size>1)return;
  solvedFlag=true;stopTimer();
  setStatus(`🎉 Hoàn thành! ${moveCount} nước · ${fmt(elapsed)}`,true);
  setButtonsEnabled(true);winSound();
}

function scramble(){
  resetPending=false;solvedFlag=false;scrambling=true;queue.length=0;
  moveCount=0;movesEl.textContent='0';resetTimer();
  setStatus('Đang xáo trộn...');setButtonsEnabled(false);
  let la=-1;
  for(let i=0;i<26;i++){
    let ai;do{ai=Math.floor(Math.random()*3);}while(ai===la);
    la=ai;
    const layer=Math.random()<0.5?-1:1;
    const angle=(Math.random()<0.5?1:-1)*Math.PI/2;
    doMove(AXES[ai].clone(),layer,angle,false,78);
  }
}

function requestReset(){
  if(animating||queue.length){queue.length=0;resetPending=true;return;}
  doReset();
}

function doReset(){
  resetPending=false;queue.length=0;
  while(cubeGroup.children.length)cubeGroup.remove(cubeGroup.children[0]);
  cubies.length=0;buildCube();
  moveCount=0;movesEl.textContent='0';resetTimer();
  solvedFlag=false;scrambling=false;
  setStatus('Sẵn sàng — kéo một mặt để xoay');setButtonsEnabled(true);
}

function fmt(ms){
  const t=Math.floor(ms/1000);
  return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');
}
function startTimer(){
  if(timerRunning)return;
  timerRunning=true;timerStart=performance.now()-elapsed;
  timerId=setInterval(()=>{elapsed=performance.now()-timerStart;timeEl.textContent=fmt(elapsed);},120);
}
function stopTimer(){timerRunning=false;if(timerId){clearInterval(timerId);timerId=null;}}
function resetTimer(){stopTimer();elapsed=0;timeEl.textContent='00:00';}

function setStatus(text,win=false){statusEl.textContent=text;statusEl.classList.toggle('win',win);}
function setButtonsEnabled(on){scrambleBtn.disabled=!on;resetBtn.disabled=!on;}

let audioCtx=null;
function tone(freq,dur=0.08,type='sine',vol=0.045){
  try{
    audioCtx=audioCtx||new (window.AudioContext||window.webkitAudioContext)();
    if(audioCtx.state==='suspended')audioCtx.resume();
    const t=audioCtx.currentTime;
    const o=audioCtx.createOscillator(),g=audioCtx.createGain();
    o.type=type;o.frequency.setValueAtTime(freq,t);
    g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
    o.connect(g);g.connect(audioCtx.destination);
    o.start(t);o.stop(t+dur);
  }catch(e){}
}
function winSound(){[523.25,659.25,783.99,1046.5].forEach((f,i)=>setTimeout(()=>tone(f,0.24,'triangle',0.07),i*115));}

function onPointerDown(e){
  if(animating||solvedFlag||scrambling)return;
  if(e.pointerType==='mouse'&&e.button!==0)return;
  const rect=canvas.getBoundingClientRect();
  const ndc=new THREE.Vector2(((e.clientX-rect.left)/rect.width)*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
  raycaster.setFromCamera(ndc,camera);
  const hits=raycaster.intersectObjects(cubeGroup.children,true);
  if(!hits.length)return;
  const hit=hits[0];
  const n=snapAxis(hit.face.normal.clone().transformDirection(hit.object.matrixWorld));
  let obj=hit.object;
  while(obj.parent&&obj.parent!==cubeGroup)obj=obj.parent;
  if(!obj||obj.parent!==cubeGroup)return;
  drag={id:e.pointerId,sx:e.clientX,sy:e.clientY,normal:n,point:hit.point.clone(),obj,done:false};
  if(controls)controls.enabled=false;
}

function onPointerMove(e){
  if(!drag||drag.done||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;
  if(Math.hypot(dx,dy)<11)return;
  drag.done=true;
  const dv=new THREE.Vector2(dx,dy).normalize();
  const N=drag.normal;
  const ts=AXES.filter(a=>Math.abs(a.dot(N))<0.5);
  if(!ts.length)return;
  const p0=screenOf(drag.point);
  let best=null;
  for(const T of ts){
    const sd=screenOf(drag.point.clone().addScaledVector(T,0.35)).sub(p0);
    if(sd.lengthSq()<1e-8)continue;
    sd.normalize();
    const d=sd.dot(dv);
    if(!best||Math.abs(d)>Math.abs(best.d))best={T,d};
  }
  if(!best)return;
  const sign=best.d>0?1:-1;
  const axis=snapAxis(new THREE.Vector3().crossVectors(N,best.T));
  const layer=Math.round(drag.obj.position.dot(axis));
  tone(260+Math.abs(layer)*70,0.05,'square',0.03);
  doMove(axis,layer,sign*Math.PI/2,true);
}

function onPointerUp(e){
  if(drag&&e.pointerId===drag.id){drag=null;if(controls)controls.enable=true;}
}

function animate(){requestAnimationFrame(animate);if(controls)controls.update();renderer.render(scene,camera);}
function onResize(){
  const w=innerWidth,h=innerHeight;
  camera.aspect=w/h;camera.updateProjectionMatrix();
  renderer.setSize(w,h); // Đã sửa ở đây
}

init();
