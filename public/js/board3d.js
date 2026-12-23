/* 3D boards (Three.js). Renders only when something changes. */
window.BR3D=(()=>{
 let R,scene,cam,boardG,pieceG,markG,env,canvas,geo={},mats={},cur='',az=0,el=.86,dist=13.5,anim=null,shown=null,failed=false;
 const V=()=>THREE,pos=i=>[i%8-3.5,(i>>3)-3.5];
 function lathe(pts){return new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),40)}
 function part(g,x=0,y=0,z=0){g.translate(x,y,z);return g}
 function pieces(){
  const T=THREE,base=[[0,0],[.36,0],[.37,.07],[.3,.11],[.31,.16],[.23,.2]],sph=(r,y,x=0,z=0)=>part(new T.SphereGeometry(r,28,18),x,y,z),box=(w,h,d,x,y,z)=>part(new T.BoxGeometry(w,h,d),x,y,z);
  const head=new T.Shape();[[-.2,0],[.22,0],[.17,.2],[.03,.3],[.27,.3],[.31,.42],[.1,.6],[.08,.72],[0,.63],[-.13,.62],[-.24,.42],[-.19,.2]].forEach((p,i)=>i?head.lineTo(...p):head.moveTo(...p));
  const horse=new T.ExtrudeGeometry(head,{depth:.16,bevelEnabled:true,bevelSize:.035,bevelThickness:.05,bevelSegments:3});horse.translate(0,.22,-.08);
  geo={p:[lathe([...base,[.13,.34],[.1,.48],[.18,.52],[.09,.55],[0,.55]]),sph(.15,.66)],
   r:[lathe([...base,[.18,.3],[.17,.62],[.27,.66],[.27,.76],[0,.76]]),box(.12,.12,.1,.19,.82,0),box(.12,.12,.1,-.19,.82,0),box(.1,.12,.12,0,.82,.19),box(.1,.12,.12,0,.82,-.19)],
   n:[lathe([...base,[.22,.24],[0,.24]]),horse],
   b:[lathe([...base,[.12,.4],[.1,.6],[.2,.64],[.1,.68],[.17,.82],[.14,.95],[0,1.06]]),sph(.06,1.11)],
   q:[lathe([...base,[.14,.45],[.11,.82],[.22,.87],[.13,.91],[.22,1.14],[.12,1.1],[0,1.16]]),sph(.08,1.23),...[0,1,2,3,4,5,6,7].map(k=>sph(.04,1.15,Math.cos(k*Math.PI/4)*.2,Math.sin(k*Math.PI/4)*.2))],
   k:[lathe([...base,[.16,.46],[.13,.9],[.23,.95],[.14,.99],[.2,1.18],[0,1.24]]),box(.08,.32,.08,0,1.38,0),box(.24,.08,.08,0,1.4,0)],
   disc:[lathe([[0,0],[.36,0],[.42,.05],[.42,.1],[.36,.15],[0,.16]])]};
 }
 function studio(){ /* a small lit room, baked into reflections */
  const T=THREE,s=new T.Scene();s.background=new T.Color('#2a3550');
  [['#ffffff',0,9,0,12,.2,12,1],['#bfe0ff',-10,3,0,.2,7,9,1],['#ffd2a8',10,2,-3,.2,5,6,1],['#ffffff',2,4,10,7,3,.2,1]].forEach(([c,x,y,z,w,h,d])=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshBasicMaterial({color:c}));m.position.set(x,y,z);s.add(m)});
  const p=new T.PMREMGenerator(R);env=p.fromScene(s,.03).texture;p.dispose();
 }
 function materials(style){
  const T=THREE,m=(o)=>new T.MeshPhysicalMaterial({envMap:env,...o});
  mats=style==='glass'?{
   w:m({color:'#d6f1ff',roughness:.03,metalness:.35,transparent:true,opacity:.8,clearcoat:1,envMapIntensity:2.2,emissive:'#4a7a96',emissiveIntensity:.3}),
   b:m({color:'#7a0512',roughness:.06,metalness:.35,transparent:true,opacity:.9,clearcoat:1,envMapIntensity:.9,emissive:'#2a0004'}),
   lt:m({color:'#cfe4f5',roughness:.08,transparent:true,opacity:.55,clearcoat:1,envMapIntensity:.9}),
   dk:m({color:'#14213d',roughness:.12,transparent:true,opacity:.82,clearcoat:1,envMapIntensity:.7}),
   frame:m({color:'#b08d57',roughness:.25,metalness:.9})}:
  {w:m({color:'#f1e7d0',roughness:.35,clearcoat:.5}),b:m({color:'#3a2418',roughness:.32,clearcoat:.6,envMapIntensity:1.2}),lt:m({color:'#d9bd8f',roughness:.55}),dk:m({color:'#7b4f2e',roughness:.55}),frame:m({color:'#4a2c19',roughness:.45})};
 }
 function init(){
  const T=THREE;R=new T.WebGLRenderer({antialias:true,alpha:true});R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.outputEncoding=T.sRGBEncoding;R.toneMapping=T.ACESFilmicToneMapping;
  canvas=R.domElement;scene=new T.Scene();cam=new T.PerspectiveCamera(36,1,.1,100);studio();pieces();
  scene.add(new T.HemisphereLight('#ffffff','#33415c',.55));const d=new T.DirectionalLight('#ffffff',.85);d.position.set(4,9,5);scene.add(d);
  boardG=new T.Group();pieceG=new T.Group();markG=new T.Group();scene.add(boardG,markG,pieceG);
  let down=null;
  canvas.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,az,el,moved:false};canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;if(Math.hypot(dx,dy)>8)down.moved=true;if(down.moved){az=down.az-dx*.008;el=Math.max(.45,Math.min(1.45,down.el+dy*.006));draw()}});
  canvas.addEventListener('pointerup',e=>{const d=down;down=null;if(!d||d.moved)return;const i=hit(e);if(i!==null){brTap(i);render()}});
  canvas.addEventListener('pointercancel',()=>down=null);
  addEventListener('resize',()=>{if(canvas.isConnected)size()});
 }
 function hit(e){const T=THREE,r=canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),cam);
  const h=ray.intersectObjects([...pieceG.children,...boardG.children.filter(c=>c.userData.i!==undefined)],true)[0];if(!h)return null;let o=h.object;while(o&&o.userData.i===undefined)o=o.parent;return o?o.userData.i:null}
 function size(){const w=canvas.parentElement?.clientWidth||320,h=Math.round(Math.min(w*.82,560));R.setSize(w,h);cam.aspect=w/h;cam.updateProjectionMatrix();draw()}
 function draw(){const flip=shown?.flip?Math.PI:0,a=az+flip,d=dist*(cam.aspect<1.15?1.12:1);cam.position.set(Math.sin(a)*Math.cos(el)*d,Math.sin(el)*d,Math.cos(a)*Math.cos(el)*d);cam.lookAt(0,-.1,0);R.render(scene,cam)}
 function buildBoard(style,game){
  const T=THREE;boardG.clear();
  const tile=new T.BoxGeometry(game==='chess'?1:.96,.16,game==='chess'?1:.96);
  for(let i=0;i<64;i++){const[x,z]=pos(i),m=new T.Mesh(tile,game==='chess'?mats[((i>>3)+i)%2?'dk':'lt']:mats.dk);m.position.set(x,-.08,z);m.userData.i=i;boardG.add(m)}
  const rim=(w,d,x,z)=>{const m=new T.Mesh(new T.BoxGeometry(w,.24,d),mats.frame);m.position.set(x,-.1,z);boardG.add(m)};rim(8.6,.3,0,-4.15);rim(8.6,.3,0,4.15);rim(.3,8,-4.15,0);rim(.3,8,4.15,0);
 }
 function piece(code,i,game){
  const T=THREE,g=new T.Group(),kind=game==='chess'?code[1]:'disc',mat=mats[code[0]];
  geo[kind].forEach(q=>g.add(new T.Mesh(q,mat)));const[x,z]=pos(i);g.position.set(x,0,z);g.userData.i=i;
  if(kind==='n')g.rotation.y=code[0]==='w'?Math.PI/2:-Math.PI/2;return g;
 }
 function marks(o){
  const T=THREE;markG.clear();const add=(i,g,color,op)=>{const m=new T.Mesh(g,new T.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));const[x,z]=pos(i);m.rotation.x=-Math.PI/2;m.position.set(x,.02,z);markG.add(m)};
  o.last.forEach(i=>add(i,new T.PlaneGeometry(.94,.94),'#f2c14e',.4));
  if(o.sel!==null)add(o.sel,new T.PlaneGeometry(.94,.94),'#3fb6ff',.65);
  o.hints.forEach(i=>add(i,o.cells[i]?new T.RingGeometry(.38,.48,32):new T.CircleGeometry(.14,24),'#3fe08f',.85));
 }
 function show(host,o){
  try{if(!R)init()}catch(e){failed=true;return render()}
  const fresh=canvas.parentElement!==host;if(fresh)host.append(canvas);
  const key=o.style+o.game;if(key!==cur){cur=key;materials(o.style);buildBoard(o.style,o.game);shown=null}
  const same=shown&&shown.cells.join()===o.cells.join()&&shown.sel===o.sel&&shown.hints.join()===o.hints.join()&&shown.flip===o.flip;
  if(same&&!fresh)return;
  const moved=shown&&o.game==='chess'&&o.last.length===2&&shown.last.join()!==o.last.join();
  shown=o;pieceG.clear();o.cells.forEach((c,i)=>{if(c)pieceG.add(piece(c,i,o.game))});marks(o);
  if(moved&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const[a,b]=o.last,g=pieceG.children.find(c=>c.userData.i===b),[x0,z0]=pos(a),[x1,z1]=pos(b),t0=performance.now();cancelAnimationFrame(anim);
   if(g)(function step(now){const k=Math.min(1,(now-t0)/420),s=k*k*(3-2*k);g.position.set(x0+(x1-x0)*s,Math.sin(Math.PI*s)*.6,z0+(z1-z0)*s);draw();if(k<1)anim=requestAnimationFrame(step)})(t0)}
  fresh?size():draw();
 }
 return{show,get failed(){return failed},square:i=>{const[x,z]=pos(i),v=new THREE.Vector3(x,.05,z).project(cam),r=canvas.getBoundingClientRect();return[r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]}};
})();
/* called after every page render */
function br3dSync(){const host=UI.view==='brain'&&document.querySelector('.c3host[data-keep]');if(host&&brBoard&&window.THREE)BR3D.show(host,brBoard)}
