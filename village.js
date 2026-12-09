const THREE_URL = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";
const CONTROLS_URL = "https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js";
const AGENTS=[["truong-phong","Trưởng phòng"],["qa-cham-bai","QA chấm bài"],["thu-thu-thuong-hieu","Thủ thư"],["nghien-cuu","Nghiên cứu"],["chien-luoc-campaign","Chiến lược"],["y-tuong-sang-tao","Ý tưởng"],["phong-noi-dung","Nội dung"],["phong-kv","KV"],["phong-video","Video"],["ads","Ads"],["phan-tich-du-lieu","Dữ liệu"],["automation-sheets","Automation"]];

function loadScript(src) {
 return new Promise((resolve, reject) => {
  const script = document.createElement("script");
  script.src = src;
  script.onload = resolve;
  script.onerror = () => { script.remove(); reject(new Error("Không tải được " + src)); };
  document.head.appendChild(script);
 });
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

export async function initVillage({ onReview }) {
 await loadScript(THREE_URL);
 await loadScript(CONTROLS_URL);
 const T = window.THREE;
 const AG = AGENTS;
 const $ = id => document.getElementById(id);
 const box = $("scene"), lbls = $("lbls");
 const still=matchMedia("(prefers-reduced-motion: reduce)").matches;
 const r=new T.WebGLRenderer({antialias:true,alpha:true});r.setPixelRatio(Math.min(devicePixelRatio,2));r.shadowMap.enabled=true;r.shadowMap.type=T.PCFSoftShadowMap;
 box.prepend(r.domElement);
 const sc=new T.Scene();
 const cam=new T.PerspectiveCamera(32,1,1,700);const HOME=new T.Vector3(34,62,22);cam.position.copy(HOME);
 const ctl=new T.OrbitControls(cam,r.domElement);
 if(ctl){ctl.enableDamping=true;ctl.maxPolarAngle=1.22;ctl.minDistance=10;ctl.maxDistance=260;ctl.autoRotate=false;ctl.autoRotateSpeed=.3;ctl.enablePan=true;ctl.screenSpacePanning=false;ctl.panSpeed=1.2;ctl.mouseButtons={LEFT:T.MOUSE.PAN,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.ROTATE};ctl.touches={ONE:T.TOUCH.PAN,TWO:T.TOUCH.DOLLY_ROTATE};if(ctl.listenToKeyEvents)ctl.listenToKeyEvents(window);ctl.keyPanSpeed=20;ctl.target.set(2,0,-30);}
 if(innerWidth<740){const off=cam.position.clone().sub(new T.Vector3(2,0,-30)).multiplyScalar(1.45);cam.position.copy(new T.Vector3(2,0,-30).add(off));}
 const hemi=new T.HemisphereLight(0xfffaf0,0xd9c27a,.5);sc.fog=new T.Fog(0xbfe6f2,150,320);sc.add(hemi);
 const sun=new T.DirectionalLight(0xfff0d8,.9);sun.position.set(-40,60,35);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0005;
 Object.assign(sun.shadow.camera,{left:-95,right:95,top:95,bottom:-95,far:260});sun.shadow.mapSize.set(4096,4096);sc.add(sun);
 const mats={},M=c=>mats[c]||(mats[c]=new T.MeshStandardMaterial({color:c,roughness:.55,metalness:0}));
 const EDGE=new T.LineBasicMaterial({color:0x4a5a50,transparent:true,opacity:.35});
 const outline=o=>{const l=new T.LineSegments(new T.EdgesGeometry(o.geometry),EDGE);o.add(l);return o;};
 const add=(geo,m,x,y,z,p=sc,sh=true)=>{const o=new T.Mesh(geo,typeof m==="number"?M(m):m);o.position.set(x,y,z);o.castShadow=sh;o.receiveShadow=true;p.add(o);return o;};
 const B=(w,h,d)=>new T.BoxGeometry(w,h,d),CY=(a,b,h,n=16)=>new T.CylinderGeometry(a,b,h,n);
 const STUD=CY(.24,.24,.18,12);const P=(x,z)=>new T.Vector3(x,0,z);
 // studs trên một tấm (instanced)
 function studs(color,pts,p=sc){const im=new T.InstancedMesh(STUD,M(color),pts.length);const m=new T.Matrix4();pts.forEach((q,i)=>{m.makeTranslation(q[0],q[1],q[2]);im.setMatrixAt(i,m);});im.castShadow=false;im.receiveShadow=true;p.add(im);return im;}
 const FLAT=CY(.24,.24,.025,10);
 function plateStuds(color,cx,cz,w,d,y,p=sc,flat=false){const pts=[];for(let i=0;i<w;i++)for(let k=0;k<d;k++)pts.push([cx-w/2+.5+i,y+.09,cz-d/2+.5+k]);if(!flat)return studs(color,pts,p);const im=new T.InstancedMesh(FLAT,new T.MeshLambertMaterial({color}),pts.length);const m=new T.Matrix4();pts.forEach((q,i)=>{m.makeTranslation(q[0],q[1],q[2]);im.setMatrixAt(i,m);});im.receiveShadow=true;p.add(im);return im;}
 // ===== BẢN ĐỒ VIỆT NAM THU NHỎ =====
 // biển
 const seaM=new T.MeshStandardMaterial({color:0x8ccbe8,roughness:.35,metalness:.05});
 const sea=new T.Mesh(new T.PlaneGeometry(520,520,1,1),seaM);sea.rotation.x=-Math.PI/2;sea.position.y=-.9;sea.receiveShadow=true;sc.add(sea);
 // đất liền hình chữ S (x, z) — Bắc ở trên (z âm)
 const OUT=[[-30,-80],[-10,-84],[10,-80],[28,-74],[32,-66],[26,-60],[18,-56],[14,-48],[10,-38],[12,-28],[18,-18],[24,-8],[28,2],[30,14],[30,26],[24,34],[18,42],[16,52],[8,62],[-2,70],[-14,76],[-24,74],[-26,66],[-20,58],[-12,52],[-8,44],[-6,34],[-1,22],[2,10],[-1,0],[-7,-10],[-11,-22],[-17,-34],[-23,-44],[-30,-52],[-36,-62],[-36,-72]];
 const shape=new T.Shape();OUT.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));
 const landGeo=new T.ExtrudeGeometry(shape,{depth:1.4,bevelEnabled:true,bevelThickness:.5,bevelSize:.9,bevelSegments:3,curveSegments:24});landGeo.rotateX(-Math.PI/2);
 const land=new T.Mesh(landGeo,new T.MeshStandardMaterial({color:0xd8c27e,roughness:.95}));land.position.y=-1.9;land.receiveShadow=true;sc.add(land);
 const sand=new T.Mesh(landGeo,new T.MeshStandardMaterial({color:0xf1e2b6,roughness:1}));sand.scale.set(1.025,1,1.012);sand.position.y=-2.1;sc.add(sand);
 const inLand=(x,z)=>{let c=false;for(let i=0,j=OUT.length-1;i<OUT.length;j=i++){const[xi,zi]=OUT[i],[xj,zj]=OUT[j];if(((zi>z)!==(zj>z))&&(x<(xj-xi)*(z-zi)/(zj-zi)+xi))c=!c;}return c;};
 // đảo nhỏ, thuyền
 const isles=[[44,-50,3],[40,30,2.5],[-40,40,3],[36,60,2]];isles.forEach(([x,z,r])=>{add(new T.CylinderGeometry(r,r*1.2,1,14),0xf1e2b6,x,-.6,z);add(new T.IcosahedronGeometry(r*.6,1),0x7bb66a,x,.4,z);});
 const boats=[];function boat(x,z,c){const g=new T.Group();g.position.set(x,-.75,z);sc.add(g);add(B(2.4,.5,.9),0x9a6b4f,0,0,0,g);add(B(.08,2,.08),0x5a4030,0,1.1,0,g);const sl=add(B(.06,1.4,1.2),c,.05,1.2,0,g);sl.rotation.y=Math.PI/2;boats.push(g);return g;}
 // ===== ĐƯỜNG =====
 const PATHC=new T.MeshStandardMaterial({color:0xf6ecd3,roughness:.9,side:T.DoubleSide}),EDGEC=new T.MeshStandardMaterial({color:0xb8a066,roughness:.9,side:T.DoubleSide}),ASPH=new T.MeshStandardMaterial({color:0x8d8a86,roughness:.9,side:T.DoubleSide});
 function ribbon(pts,w,mat,y){const pos=[],idx=[];pts.forEach((p,i)=>{const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)];const dx=b.x-a.x,dz=b.z-a.z;const l=Math.hypot(dx,dz)||1;const nx=-dz/l*w/2,nz=dx/l*w/2;pos.push(p.x+nx,y,p.z+nz,p.x-nx,y,p.z-nz);if(i){const k=i*2;idx.push(k-2,k-1,k,k-1,k+1,k);}});
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();const m=new T.Mesh(g,mat);m.receiveShadow=true;sc.add(m);return m;}
 // Quốc lộ 1A uốn dọc chữ S
 const QL=new T.CatmullRomCurve3([[10,-72],[-4,-73],[-13,-70],[-13,-60],[-9,-52],[-2,-46],[-5,-40],[-9,-31],[-6,-22],[3,-14],[11,-8],[13,0],[13,10],[19,18],[22,24],[15,32],[7,40],[1,46],[-6,54],[-12,62]].map(([x,z])=>new T.Vector3(x,0,z)));
 const ROAD=QL.getSpacedPoints(260);ribbon(ROAD,3.2,EDGEC,.03);ribbon(ROAD,2.6,ASPH,.05);
 const dashes=[];for(let i=2;i<ROAD.length-2;i+=4){const a=ROAD[i],b=ROAD[i+1];dashes.push(a,b);}
 for(let i=0;i<dashes.length;i+=2)ribbon([dashes[i],dashes[i+1]],.18,new T.MeshBasicMaterial({color:0xffffff,side:T.DoubleSide}),.07);
 const nearRoad=(x,z)=>{let bi=0,bd=1e9;ROAD.forEach((p,i)=>{const d=(p.x-x)**2+(p.z-z)**2;if(d<bd){bd=d;bi=i;}});return bi;};
 const spur=(x,z)=>{const i=nearRoad(x,z);ribbon([ROAD[i],new T.Vector3(x,0,z)],1.6,PATHC,.04);};
 // ===== CÂY, CẢNH =====
 const GREENS=[0x5f9e57,0x6fae5f,0x4f8a4c,0x7bb66a];const leafM=GREENS.map(c=>new T.MeshStandardMaterial({color:c,roughness:.85,flatShading:true}));
 const BLOOM={dao:new T.MeshStandardMaterial({color:0xf4b6cc,roughness:.8,flatShading:true}),mai:new T.MeshStandardMaterial({color:0xf3d25a,roughness:.8,flatShading:true})};
 function realTree(x,z,q=1,k=0,m){add(CY(.18*q,.32*q,2.2*q,8),0x7a5238,x,1.1*q,z);const mm=m||leafM[k%4];[[0,2.9,0,1.5],[.8,2.5,.3,1.05],[-.7,2.6,-.4,1.1],[.1,3.7,-.1,1.05],[-.3,2.3,.8,.9]].forEach(([dx,dy,dz,rr])=>add(new T.IcosahedronGeometry(rr*q,1),mm,x+dx*q,dy*q,z+dz*q));}
 function pine(x,z,q=1,k=0){add(CY(.15*q,.22*q,1*q,8),0x7a5238,x,.5*q,z);[[1.5,1.6,1.4],[1.15,1.4,2.3],[.75,1.2,3.1]].forEach(([rr,h,y])=>add(new T.ConeGeometry(rr*q,h*q,9),leafM[(k+1)%4],x,y*q,z));}
 function palm(x,z,q=1){const tr=add(CY(.14*q,.2*q,3.4*q,7),0x9a7350,x,1.7*q,z);tr.rotation.z=.12;for(let k=0;k<6;k++){const l=add(B(.25*q,.06*q,2*q),leafM[1],x+.2*q,3.4*q,z);l.rotation.y=k*Math.PI/3;l.rotation.x=.45;l.translateZ(.8*q);}}
 function bush(x,z,m){add(new T.IcosahedronGeometry(.65,1),m,x,.45,z);add(new T.IcosahedronGeometry(.48,1),m,x+.55,.35,z+.2);}
 const WOOD=0xb07a52,WOOD2=0x8e5e3c;
 function bench(x,z,ry){const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ry;sc.add(g);add(B(2,.12,.55),WOOD,0,.55,0,g);add(B(2,.5,.1),WOOD,0,.9,-.25,g);for(const sx of[-.85,.85])add(B(.1,.55,.5),0x3a3a3a,sx,.27,0,g);}
 function traDa(x,z){const g=new T.Group();g.position.set(x,0,z);sc.add(g);add(B(1,.45,.6),0x6b8fd6,0,.22,0,g);add(CY(.12,.12,.18,8),0xffffff,.2,.54,0,g);for(const [sx,sz,c] of [[-.9,0,0xe2463a],[.9,0,0x3f7fd9],[0,.8,0xe2463a],[0,-.8,0x3f7fd9]])add(CY(.22,.18,.35,10),c,sx,.17,sz,g);}
 function moto(x,z,ry,c){const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ry;sc.add(g);add(B(.35,.35,1.3),c,0,.55,0,g);add(B(.3,.2,.6),0x2b2b2b,0,.8,-.2,g);for(const wz of[-.5,.5]){const w=add(CY(.28,.28,.14,12),0x2b2b2b,0,.28,wz,g);w.rotation.z=Math.PI/2;}return g;}
 const lampMat=new T.MeshStandardMaterial({color:0xffe08a,emissive:0x000000});
 function lanterns(pts,y=3.2){for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];for(let k=0;k<5;k++){const f=k/5;add(new T.SphereGeometry(.22,8,6),k%2?lampMat:new T.MeshStandardMaterial({color:[0xe2463a,0xf2a03a,0xd63a86][k%3],emissive:0x000000}),a.x+(b.x-a.x)*f,y-Math.sin(f*Math.PI)*.4,a.z+(b.z-a.z)*f,sc,false);}}}
 // nhà ống phố cổ
 const TUBE=[0xf6d7a7,0xf3c6c0,0xcfe3d6,0xd8d0ee,0xf7e7b4,0xc9dcef];
 function tubeHouse(x,z,ry,k){const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ry;sc.add(g);const h=2.6+(k%3)*.9;outline(add(B(1.8,h,3),TUBE[k%6],0,h/2,0,g));
  const rf=add(new T.ConeGeometry(1.5,.9,4),0xb5553a,0,h+.45,0,g);rf.rotation.y=Math.PI/4;rf.scale.set(1,1,1.6);
  add(B(1.9,.12,.6),0xffffff,0,h*.55,1.75,g);add(B(.9,1.3,.1),0x6b4a35,0,.65,1.52,g);add(B(.8,.7,.1),0xffffff,0,h*.75,1.52,g);
  if(k%2)add(new T.IcosahedronGeometry(.3,0),leafM[2],.6,h*.55+.3,1.8,g);return g;}
 // ===== CÔNG TRÌNH DANH LAM =====
 const GCOL=[[0xe06a9e,0xc9548a,0xf8d3e3],[0x5c9be0,0x4683cc,0xd6e6f8],[0xefc243,0xd9a92b,0xfbefc6],[0x8c7ae0,0x7562cc,0xe4defa]];
 const glow=()=>new T.MeshStandardMaterial({color:0xfff4d0,emissive:0x000000,roughness:.4});
 const RED=0xc0392b,TILE=0x9b4a32,STONE=0xd9d2c2,BRK=0xb8613f;
 function curvedRoof(g,w,d,y,c){const r=add(new T.ConeGeometry(Math.max(w,d)*.72,1.1,4),c,0,y,0,g);r.rotation.y=Math.PI/4;r.scale.set(w/Math.max(w,d),1,d/Math.max(w,d));for(const sx of[-1,1])for(const sz of[-1,1]){const t=add(new T.ConeGeometry(.12,.5,5),c,sx*w*.5,y-.2,sz*d*.5,g);t.rotation.z=-sx*.9;}}
 const LM={
  cotco(g,W){add(B(5,1.2,5),STONE,0,.6,0,g);add(B(4,1.1,4),0xcbbfa8,0,1.75,0,g);add(B(3,1,3),STONE,0,2.8,0,g);add(CY(.9,1,4.5,8),0xcbbfa8,0,5.5,0,g);add(CY(1.1,1.1,.6,8),STONE,0,8,0,g);add(CY(.06,.06,3,6),0x444444,0,9.8,0,g);const f=add(B(1.6,1,.05),0xda251d,.8,10.6,0,g,false);add(new T.OctahedronGeometry(.18),0xffde00,.8,10.6,.06,g,false);for(const x of[-1.2,0,1.2])add(B(.5,.5,.12),W,x,1.75,2.02,g,false);return 11.5;},
  vanmieu(g,W){add(B(7,.6,4),STONE,0,.3,0,g);for(const x of[-2.6,2.6]){add(B(1.6,3.6,1.6),0xf0e7d3,x,2.1,0,g);curvedRoof(g,1.8,1.8,4.3,TILE);g.children.slice(-5).forEach(o=>o.position.x+=x);}
   add(B(3,2,2.2),0xf0e7d3,0,1.6,0,g);add(B(2.6,2,2),RED,0,3.6,0,g);const w=add(new T.CircleGeometry(.5,16),W,0,3.7,1.02,g,false);curvedRoof(g,3.4,2.6,5,TILE);add(B(2.4,1,1.8),RED,0,5.9,0,g);curvedRoof(g,3,2.2,6.9,TILE);
   for(let k=0;k<4;k++){add(new T.SphereGeometry(.35,8,6),0x7a7a6e,-2.2+k*1.5,.75,3,g).scale.set(1.3,.6,1);add(B(.6,.9,.12),0xbdb4a2,-2.2+k*1.5,1.3,3,g);}return 7.8;},
  ponagar(g,W){add(new T.CylinderGeometry(6,7.5,1.6,16),0x8fae6a,0,.8,0,g);[[0,0,1.3],[-2.6,.6,.9],[2.5,.5,.95]].forEach(([x,z,s])=>{for(let l=0;l<4;l++)add(B((2.4-l*.45)*s,(1.6-l*.2)*s,(2.4-l*.45)*s),l%2?BRK:0xa9563a,x,1.6+(l*1.45+.8)*s,z,g);add(new T.ConeGeometry(.5*s,1.2*s,4),BRK,x,1.6+6.6*s,z,g);add(B(.6*s,1*s,.1),W,x,2.4*s+1.4,z+1.22*s,g,false);});return 10.5;},
  halong(g,W){[[0,0,4.5,1.6],[-3,2,3.2,1.2],[3,-2,3.8,1.3],[2,3.5,2.4,1],[-2.5,-2.5,2.8,1.1]].forEach(([x,z,h,r])=>{const k=add(new T.CylinderGeometry(r*.7,r,h,7),0x9a9a8e,x,h/2-.8,z,g);add(new T.IcosahedronGeometry(r*.75,1),leafM[0],x,h-.5,z,g);});
   const jb=new T.Group();jb.position.set(-1,-.6,-4.5);g.add(jb);add(B(2.8,.6,1),0x8a5a3c,0,0,0,jb);for(const x of[-.7,.5]){add(B(.07,2.2,.07),0x5a4030,x,1.3,0,jb);const s=add(B(.9,1.6,.05),0xc0603a,x,1.4,0,jb);s.material=new T.MeshStandardMaterial({color:0xc0603a});}const lw=add(B(.5,.4,.3),W,1,.4,0,jb);boats.push(jb);return 6;},
  cauvang(g,W){add(new T.CylinderGeometry(6.5,8,3,14),0x6fae5f,0,1.5,0,g);const c=new T.CatmullRomCurve3([[-7,5.2,-1],[-4,5.4,1.5],[0,5.5,2.5],[4,5.4,1.5],[7,5.2,-1]].map(a=>new T.Vector3(...a)));add(new T.TubeGeometry(c,30,.55,8),0xe8bd3c,0,0,0,g);
   for(const [x,z] of[[-2,3.2],[2,3.2]]){add(B(1.4,2.2,1.1),0x8d8f80,x,3.4,z,g);for(let f=0;f<4;f++){const fg=add(CY(.17,.17,1,6),0x8d8f80,x-.5+f*.33,4.6,z+.2,g);}add(new T.IcosahedronGeometry(.4,0),leafM[3],x+.5,3,z+.5,g);}
   add(B(.6,.4,.6),W,0,5.8,2.5,g,false);return 8;},
  hoian(g,W){for(let k=0;k<4;k++){const x=-4.5+k*3;add(B(2.6,2.6,3),0xf2c94c,x,1.3,0,g);curvedRoof(g,2.8,3.2,3,0x8a4a32);g.children.slice(-5).forEach(o=>o.position.x+=x);add(B(.9,1.4,.1),0x6b3e26,x,.7,1.52,g);add(B(.8,.6,.1),W,x,2,1.52,g,false);}
   const a=[new T.Vector3(-6,0,2.6),new T.Vector3(-2,0,2.6),new T.Vector3(2,0,2.6),new T.Vector3(6,0,2.6)].map(p=>p.add(g.position));lanterns(a,3.3);return 5.5;},
  nhahat(g,W){add(B(9,.6,5.5),STONE,0,.3,0,g);outline(add(B(8,3.6,4.5),0xf4ead2,0,2.4,0,g));for(let k=0;k<6;k++)add(CY(.22,.22,3,10),0xffffff,-3+k*1.2,2.1,2.4,g);add(B(8.4,.5,4.9),0xe9dcbc,0,4.45,0,g);
   add(new T.CylinderGeometry(1.4,2.2,1.6,4),0x7d9a8e,0,5.5,0,g).rotation.y=Math.PI/4;add(new T.SphereGeometry(.9,12,8,0,Math.PI*2,0,Math.PI/2),0x7d9a8e,0,6.3,0,g);for(const x of[-2.5,2.5])add(B(.8,1.2,.1),W,x,3.2,2.27,g,false);return 8;},
  chuacau(g,W){const can=add(B(10,.1,2.6),0x6fb6d8,0,.07,0,g,false);add(B(5,.6,3.4),0xa86a4a,0,1.2,0,g);add(B(4.6,1.8,2.8),0xf2c94c,0,2.4,0,g);curvedRoof(g,5.4,3.6,3.9,0x8a4a32);add(B(1.2,1.3,.1),W,0,2.3,1.45,g,false);for(const x of[-2.2,2.2])add(B(.6,1.2,3),0xa86a4a,x,.6,0,g);return 5.5;},
  caurong(g,W){add(B(14,.1,3),0x6fb6d8,0,.07,0,g,false);add(B(14,.4,2),0x9a9a96,0,1.6,0,g);const pts=[];for(let k=0;k<=40;k++){const x=-6.5+k*13/40;pts.push(new T.Vector3(x,2.4+Math.abs(Math.sin(k/40*Math.PI*3))*2.6,0));}add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),60,.32,8),0xf2c230,0,0,0,g);
   add(new T.ConeGeometry(.6,1.4,6),0xf2c230,6.9,2.8,0,g).rotation.z=-Math.PI/2;add(new T.SphereGeometry(.15,6,4),0x2b2b2b,7.1,3.05,.3,g);for(const x of[-5,0,5])add(B(.8,1.6,.8),0x9a9a96,x,.8,0,g);const fire=add(new T.ConeGeometry(.35,1.6,8),W,8.2,2.8,0,g,false);fire.rotation.z=-Math.PI/2;return 6.5;},
  l81(g,W){add(B(6,.6,6),STONE,0,.3,0,g);[[2.6,16],[2,19],[1.6,21],[1.2,22.5],[.8,23.5]].forEach(([w,h],k)=>{const o=add(B(w,h,w),0x9db8cc,(k%2-.5)*.6,h/2+.6,(k%3-1)*.4,g);});add(CY(.05,.05,2,6),0x666666,0,25,0,g);for(let y=3;y<20;y+=2.4)add(B(2.7,.12,2.7),W,0,y,0,g,false);return 26;},
  bitexco(g,W){add(B(5,.6,5),STONE,0,.3,0,g);add(CY(1.4,2.2,16,16),0xb7c6cf,0,8.6,0,g);const hp=add(CY(2,1.6,.4,16),0x6d7f8a,1.2,12,0,g);for(let y=3;y<16;y+=2)add(CY(1.42+(16-y)*.05,1.42+(16-y)*.05,.15,16),W,0,y,0,g,false);add(new T.ConeGeometry(1.3,2.4,16),0xb7c6cf,0,17.8,0,g);return 19;},
  longbien(g,W){add(B(18,.1,4),0x8fb8cf,0,.07,0,g,false);for(let k=-2;k<=2;k++){add(B(.9,2.2,1.4),0x8a8a86,k*4,1.1,0,g);}
   add(B(17,.3,1.6),0x7a5a4a,0,2.3,0,g);for(let k=-2;k<2;k++){const cx=k*4+2;for(let s=0;s<=8;s++){const a=s/8*Math.PI,x=cx-2+s*.5;add(B(.12,.12,1.5),0x8b4a32,x,2.4+Math.sin(a)*1.8,0,g);}for(const side of[-.7,.7])for(let s=0;s<4;s++){const d=add(B(.08,2,.08),0x8b4a32,cx-1.5+s,3.2,side,g);d.rotation.z=s%2?.5:-.5;}}
   add(B(.6,.5,.6),W,0,4.6,0,g,false);return 5.5;}
 };
 // vị trí: [hàm, x, z, quay]
 const SPOT={"truong-phong":["cotco",-25,-70,0],"qa-cham-bai":["vanmieu",-20,-50,.3],"thu-thu-thuong-hieu":["ponagar",23,23,-.9],"nghien-cuu":["halong",38,-70,-.6],"chien-luoc-campaign":["cauvang",-5,-10,.2],"y-tuong-sang-tao":["hoian",9,-1,0],"phong-noi-dung":["nhahat",16,-56,-.3],"phong-kv":["chuacau",5,5,0],"phong-video":["caurong",17,-9,.5],"ads":["l81",4,47,0],"phan-tich-du-lieu":["bitexco",-7,56,0],"automation-sheets":["longbien",10,-79,0]};
 const SPARK=new T.MeshStandardMaterial({color:0xfff2a8,emissive:0xffe066,emissiveIntensity:.6,transparent:true,opacity:0});
 const houses=[];
 AG.forEach(([id,name],idx)=>{const [fn,x,z,ry]=SPOT[id];const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ry;sc.add(g);const W=glow();const top=LM[fn](g,W);
  g.updateMatrixWorld(true);const front=new T.Vector3(0,0,5.2).applyMatrix4(g.matrixWorld);const desk=new T.Vector3(2.2,0,5.4).applyMatrix4(g.matrixWorld);
  add(B(1.6,.14,.8),0xffffff,desk.x,.92,desk.z-.8);for(const sx of[-.6,.6])add(B(.16,.78,.16),0xffffff,desk.x+sx,.45,desk.z-.8);const lapM=new T.MeshStandardMaterial({color:0x2b2b2b,emissive:0x000000});add(B(.7,.05,.45),0x888888,desk.x,1.02,desk.z-.85);const lp=add(B(.7,.45,.05),lapM,desk.x,1.26,desk.z-1.06);lp.rotation.x=-.25;
  spur(front.x,front.z);
  const smoke=[...Array(4)].map(()=>add(new T.OctahedronGeometry(.28),SPARK.clone(),0,top,0,g,false));
  houses.push({g,winM:W,lapM,smoke,smokeY:top,door:front,desk,x,z,name,id,idx,top:new T.Vector3(x,top+1.5,z)});});
 // ===== HỒ GƯƠM (cảnh) =====
 const lake=new T.Group();lake.position.set(-2,0,-62);sc.add(lake);
 const water=add(new T.CircleGeometry(6.5,40),new T.MeshStandardMaterial({color:0x6fb8a6,roughness:.25}),0,.06,0,lake,false);water.rotation.x=-Math.PI/2;water.scale.set(1,1.5,1);
 add(new T.TorusGeometry(6.6,.35,6,48),0xd9d2c2,0,.1,0,lake).rotation.x=-Math.PI/2;lake.children[lake.children.length-1].scale.set(1,1.5,1);
 add(CY(1.2,1.4,.4,12),0x8fae6a,0,.2,1.5,lake);
 for(let l=0;l<3;l++)add(B(1.3-l*.3,1-l*.15,1.1-l*.25),0xe9dfc8,0,.9+l*.95,1.5,lake);const tr=add(new T.ConeGeometry(.55,.6,4),TILE,0,3.6,1.5,lake);tr.rotation.y=Math.PI/4;
 const tc=new T.CatmullRomCurve3([[3.5,.15,-6],[4.6,1.4,-4.2],[5.4,1.6,-2.5],[6.4,.15,-1]].map(a=>new T.Vector3(...a)));add(new T.TubeGeometry(tc,20,.28,6),0xc0392b,0,0,0,lake);
 add(CY(1.3,1.5,.4,12),0x8fae6a,4,.2,-6.8,lake);add(B(1.6,1.1,1.4),RED,4,.9,-6.8,lake);curvedRoof(lake,2,1.8,1.9,TILE);lake.children.slice(-5).forEach(o=>{o.position.x+=4;o.position.z-=6.8;});
 add(new T.OctahedronGeometry(.3),0xefc243,0,4.2,1.5,lake);
 spur(-2,-52);
 // ===== NGỌ MÔN HUẾ (HQ) =====
 const hall=new T.Group();hall.position.set(4,0,-28);sc.add(hall);
 { const STN=0xb9ac92,STN2=0xa59880,GOLD=0xe3b23c,GREENT=0x3f8a5a,RC=0xb0342a;
  add(B(16,.4,12),0xe9dcb8,0,.2,1,hall);
  outline(add(B(12,3.2,3.6),STN,0,1.6,-1.5,hall));for(const x of[-5.2,5.2])outline(add(B(2.4,3.2,6.5),STN2,x,1.6,1.4,hall));
  for(const x of[-2.6,0,2.6]){add(B(x?1.3:1.7,x?1.9:2.3,.2),0x3a2a1e,x,x?.95:1.15,.32,hall,false);}
  add(B(12.4,.35,4),0x8a7d66,0,3.35,-1.5,hall);
  const PAV=(px,pz,w,d,s)=>{for(let i=0;i<5;i++)for(const zz of[-d/2,d/2])add(CY(.12*s,.12*s,1.6*s,8),RC,px-w/2+i*w/4,3.5+.8*s,pz+zz,hall);
   add(B(w,.2*s,d),0x7a2a22,px,3.5+1.65*s,pz,hall);
   [[w+1.6*s,d+1.4*s,.55,GOLD],[w+.4*s,d+.5*s,.5,GREENT],[w*.75,d*.75,.45,GOLD]].forEach(([ww,dd,h,c],l)=>{const r=add(new T.CylinderGeometry(Math.hypot(ww,dd)*.36,Math.hypot(ww,dd)*.5,h*s*1.6,4),c,px,3.5+(2.05+l*.75)*s,pz,hall);r.rotation.y=Math.PI/4;r.scale.set(ww/Math.hypot(ww,dd)*1.41,1,dd/Math.hypot(ww,dd)*1.41);});
   for(const sx of[-1,1])for(const sz of[-1,1]){const t=add(new T.ConeGeometry(.12*s,.6*s,5),GOLD,px+sx*(w/2+.8*s),3.5+2.15*s,pz+sz*(d/2+.7*s),hall);t.rotation.z=-sx*.9;}};
  PAV(0,-1.5,5,2.6,1.15);PAV(-5.2,1.2,1.8,2.2,.8);PAV(5.2,1.2,1.8,2.2,.8);
  add(CY(.06,.06,3,6),0x444444,0,9.4,-1.5,hall);
  for(const x of[-6.8,6.8])realTree(x,5.5,.6,x>0?1:2,BLOOM.mai);
  const moat=add(B(18,.08,1.6),0x6fb8a6,0,.09,7.8,hall,false); }
 const flag=add(B(1.2,.7,.04),0xf2c94c,.6,10.4,-1.5,hall,false);const star=add(new T.OctahedronGeometry(.35),0xe3b23c,0,8.6,-1.5,hall);
 const hallPos=new T.Vector3(4,0,-19);spur(4,-19.5);
 const hallSlot={x:4,z:-28};const fx=0,fz=0;const drops=[];
 for(let k=0;k<9;k++){const a=k/9*Math.PI*2+.3;realTree(-2+Math.cos(a)*9,-62+Math.sin(a)*12,.5,k,k%3?null:BLOOM.dao);}
 bench(-2,-51.8,0);bench(-8.5,-56,Math.PI/2);bench(4.5,-56,-Math.PI/2);
 // ===== PHỐ CỔ HÀ NỘI =====
 const ST=[{z:-75,x0:-16,x1:2}];
 ST.forEach((s,si)=>{const pts=[];for(let x=s.x0;x<=s.x1;x+=1)pts.push(new T.Vector3(x,0,s.z+Math.sin(x*.15)*.6));ribbon(pts,2.4,EDGEC,.03);ribbon(pts,2,PATHC,.045);
  let k=si*7;for(let x=s.x0+1;x<s.x1;x+=3.4){k++;const zz=s.z+Math.sin(x*.15)*.6;const blocked=Object.values(SPOT).some(([, lx,lz])=>Math.hypot(lx-x,lz-zz)<8)||Math.hypot(x+2,zz+62)<12;if(blocked)continue;
   if(inLand(x,zz-3.2))tubeHouse(x,zz-3.2,0,k);
   if(k%5===0){add(CY(.08,.08,4,6),0x4a4a4a,x+1,2,zz-1.5);}
   if(k%6===2)traDa(x+.6,zz+1.6);if(k%4===1)moto(x-.4,zz-1.6,Math.PI/2,[0xe2463a,0x3f7fd9,0xffffff,0x2b2b2b][k%4]);if(k%7===3)realTree(x,zz+1.8,.5,k);}
  const wires=[];for(let x=s.x0+2;x<s.x1;x+=10.5){wires.push(new T.Vector3(x,3.8,s.z-1.5),new T.Vector3(x+10.5,3.6,s.z-1.5),new T.Vector3(x,3.6,s.z-1.4),new T.Vector3(x+10.5,3.9,s.z-1.6));}
  sc.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(wires),new T.LineBasicMaterial({color:0x333333})));});
 // nhà ống dọc quốc lộ khu Hà Nội + gánh hàng rong
 function ganh(x,z,ry,flower){const g=new T.Group();g.position.set(x,0,z);g.rotation.y=ry;sc.add(g);const pole=add(B(2.4,.07,.07),0x9a7350,0,1.5,0,g);
  for(const sx of[-1.1,1.1]){for(const dy of[.55,.95])add(B(.03,.8,.03),0x7a5a3a,sx,1.1,0,g);add(CY(.45,.35,.4,12),0xd9b25a,sx,.6,0,g);
   if(flower){for(let k=0;k<5;k++)add(new T.SphereGeometry(.14,6,4),[0xf4b6cc,0xf3d25a,0xffffff,0xe2463a,0xc8b9ec][k],sx+(k-2)*.12,.9+(k%2)*.12,(k%3-1)*.12,g,false);}
   else add(new T.SphereGeometry(.3,8,6),[0xf2a03a,0x7bb66a][sx>0?1:0],sx,.85,0,g).scale.set(1,.5,1);}
  const hat=add(new T.ConeGeometry(.5,.32,14),0xf3e2b0,0,1.95,.35,g);return g;}
 {let k=40;for(let i=0;i<ROAD.length;i+=7){const p=ROAD[i];if(p.z>-44)break;const q=ROAD[Math.min(ROAD.length-1,i+1)];const dx=q.x-p.x,dz=q.z-p.z,l=Math.hypot(dx,dz)||1;const nx=-dz/l,nz=dx/l;
  for(const side of[1,-1]){const x=p.x+nx*side*4.2,z=p.z+nz*side*4.2;k++;
   const near=Object.values(SPOT).some(([, lx,lz])=>Math.hypot(lx-x,lz-z)<8)||((x+2)**2/100+(z+62)**2/196<1);if(near||!inLand(x,z))continue;
   if(k%3!==0)tubeHouse(x,z,Math.atan2(-nx*side,-nz*side),k);
   else ganh(p.x+nx*side*2.3,p.z+nz*side*2.3,Math.atan2(dx,dz)+Math.PI/2,k%2===0);}}}
 // ===== RẢI CẢNH QUAN =====
 let seed=3;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
 const busy=(x,z)=>Object.values(SPOT).some(([, lx,lz])=>Math.hypot(lx-x,lz-z)<9)||Math.hypot(x+2,z+62)<11||Math.hypot(x-4,z+27)<11||ROAD.some(p=>Math.abs(p.x-x)<2.6&&Math.abs(p.z-z)<2.6)||ST.some(s=>Math.abs(z-s.z)<5&&x>s.x0-1&&x<s.x1+1);
 for(let n=0,k=0;n<150&&k<5000;k++){const x=(rnd()-.5)*76,z=-86+rnd()*164;if(!inLand(x,z)||busy(x,z)||(z<-44&&rnd()<.6))continue;n++;
  const south=z>30,north=z<-40;const r=n%9;
  if(r<4)realTree(x,z,.7+rnd()*.5,n,north&&n%5===0?BLOOM.dao:south&&n%5===0?BLOOM.mai:null);else if(r<6)(south?palm(x,z,.9+rnd()*.3):pine(x,z,.8+rnd()*.4,n));else if(r<8)bush(x,z,leafM[n%4]);else{realTree(x,z,.6,n);}}
 for(let i=0;i<14;i++){const p=ROAD[10+i*17];if(p&&!busy(p.x+3,p.z))bench(p.x+2.6,p.z,Math.PI/2);}
 [[30,-56,0xffffff],[34,-62,0xf2a03a],[33,18,0xe2463a],[35,8,0xffffff],[-30,44,0xf2c230]].forEach(([x,z,c])=>boat(x,z,c));
 // hạt cát / hoa lấm tấm
 for(let i=0;i<120;i++){const x=(rnd()-.5)*76,z=-86+rnd()*164;if(inLand(x,z)&&!busy(x,z))add(CY(.16,.16,.2,8),[0xf4b6cc,0xffffff,0xf3d25a][i%3],x,.12,z,sc,false);}
 // minifig LEGO
 const SK=0xffdcc4,TORSO=[...Array(12)].map((_,i)=>GCOL[Math.floor(i/3)][1]);
 const HAIR=[0x5a4a42,0x8a6650,0xe8c98a,0x5a4a42,0xc98a9e,0x8a6650];
 function minifig(i){const g=new T.Group();sc.add(g);const tc=TORSO[i%12];
  const legs=[-.16,.16].map(x=>{const p=new T.Group();p.position.set(x,.55,0);g.add(p);add(CY(.13,.15,.45,10),0x7a8aa8,0,-.22,0,p);add(new T.SphereGeometry(.17,10,8),0x6b5a52,0,-.48,.05,p).scale.set(1,.6,1.3);return p;});
  const torso=add(new T.SphereGeometry(.42,16,12),tc,0,.95,0,g);torso.scale.set(1,1.05,.85);
  add(new T.SphereGeometry(.2,10,8),0xffffff,0,.95,.3,g).scale.set(1,1,.4);
  const arms=[-.42,.42].map(x=>{const p=new T.Group();p.position.set(x,1.12,0);g.add(p);add(CY(.1,.11,.4,8),tc,0,-.18,0,p);add(new T.SphereGeometry(.13,10,8),SK,0,-.42,0,p);return p;});
  const head=new T.Group();head.position.y=1.85;g.add(head);
  add(new T.SphereGeometry(.62,24,18),SK,0,0,0,head).scale.set(1.08,1,1);
  for(const ex of[-.2,.2]){add(new T.SphereGeometry(.1,12,10),0x2b2b2b,ex,.02,.55,head,false).scale.set(1,1.25,.6);add(new T.SphereGeometry(.035,8,6),0xffffff,ex+.035,.07,.6,head,false);
   const bl=add(new T.CircleGeometry(.11,16),new T.MeshBasicMaterial({color:0xff9fb5,transparent:true,opacity:.7}),ex*1.6,-.15,.55,head,false);bl.rotation.y=ex>0?.45:-.45;}
  const sm=add(new T.TorusGeometry(.08,.022,6,14,Math.PI),0x2b2b2b,0,-.17,.6,head,false);sm.rotation.z=Math.PI;
  if(i===0){add(CY(.5,.5,.06,20),0x5d8a6c,0,.5,0,head);add(CY(.34,.38,.32,20),0x5d8a6c,0,.68,0,head);}
  else{add(new T.SphereGeometry(.66,20,14,0,Math.PI*2,0,1.25),HAIR[i%6],0,.06,-.04,head);
   if(i%3===1){add(new T.SphereGeometry(.18,10,8),HAIR[i%6],-.5,.35,-.1,head);add(new T.SphereGeometry(.18,10,8),HAIR[i%6],.5,.35,-.1,head);}
   if(i%3===2)add(new T.TorusGeometry(.16,.06,8,16),[0xf4b6cf,0xf6e1a0,0xc9b8f0][i%3],.32,.5,.1,head,false);}
  if(i%3===0){const hat=add(new T.ConeGeometry(.95,.55,20),0xf3e2b0,0,.62,0,head);}
  const bike=new T.Group();g.add(bike);add(B(.4,.4,1.6),[0xe2463a,0x3f7fd9,0xffffff][i%3],0,.35,0,bike);add(B(.35,.2,.7),0x2b2b2b,0,.62,-.25,bike);for(const wz of[-.6,.6]){const w=add(CY(.3,.3,.16,12),0x2b2b2b,0,.3,wz,bike);w.rotation.z=Math.PI/2;}bike.visible=false;
  g.scale.setScalar(1.25);return{g,legs,arms,head,bike};}
 const bots=houses.map((h,i)=>{const m=minifig(i);m.g.position.copy(h.door).add(new T.Vector3(-1.2,0,.8));return Object.assign(m,{h,path:[],wait:Math.random()*3,phase:Math.random()*6,on:false,atDesk:false,hop:0});});
 // đường đi theo lưới phố
 function route(b,dx,dz){const p=b.g.position;const ia=nearRoad(p.x,p.z),ib=nearRoad(dx,dz);const pts=[];
  if(Math.abs(ia-ib)<=2){pts.push(P(dx,dz));b.path=pts;b.moto=false;return;}
  pts.push(ROAD[ia].clone());const s=ia<ib?1:-1;for(let i=ia;s>0?i<ib:i>ib;i+=s*2){pts.push(ROAD[i].clone());}pts.push(ROAD[ib].clone(),P(dx,dz));b.path=pts;b.moto=Math.abs(ia-ib)>40;}
 const goDesk=b=>route(b,b.h.desk.x,b.h.desk.z-.1);
 function wander(b){const k=Math.random();
  if(k<.25){const o=houses[Math.floor(Math.random()*houses.length)];route(b,o.door.x+(Math.random()-.5)*2,o.door.z+(Math.random()-.5)*2);}
  else if(k<.45){route(b,hallPos.x+(Math.random()-.5)*5,hallPos.z+Math.random()*1.5);}
  else{const a=Math.random()*Math.PI*2,rr=2+Math.random()*3;const x=b.h.door.x+Math.cos(a)*rr,z=b.h.door.z+Math.abs(Math.sin(a))*rr;b.path=[P(x,z)];b.moto=false;}}
 // nhãn HTML
 const mk=c=>{const d=document.createElement("div");d.className=c;lbls.appendChild(d);return d;};
 const hl=houses.map(()=>mk("lbl")),bub=bots.map(()=>mk("bub")),hallL=document.createElement("button");
 hallL.className="lbl hall";lbls.appendChild(hallL);
 hallL.addEventListener("click",openReview);
 let rooms = {}, tasks = new Map(), selectedHouse = null;
 function roomState(id) {
  const room = rooms[id];
  const steps = Array.isArray(room?.buoc) ? room.buoc : [];
  const complete = Math.min(steps.length || 1, Math.max(0, Math.floor(Number(room?.xong) || 0)));
  const task = typeof room?.task === "string" ? room.task : "";
  const done = !!room && complete >= (steps.length || 1);
  return { steps, complete, task, done, active: !!task && !done };
 }
 function sync(phong, allTasks, wait) {
  rooms = phong || {};
  tasks = new Map(allTasks.map(task => [task.id, task]));
  let working = 0;
  for (const bot of bots) {
   const {id, idx, name} = bot.h;
   const state = roomState(id);
   const wasActive = bot.on;
   bot.on = state.active;
   if (bot.on) working++;
   bot.h.winM.emissive.setHex(bot.on ? 0xffd27a : 0);
   bot.h.lapM.emissive.setHex(bot.on ? 0x32C864 : 0);
   if (bot.on && !wasActive) { goDesk(bot); bot.atDesk = false; }
   if (!bot.on && wasActive) { bot.path = []; bot.atDesk = false; bot.wait = 1; bot.hop = 1; }
   const status = state.done ? "Xong" : !state.active ? "Rảnh" :
    state.steps.length ? `${state.complete + 1}/${state.steps.length}` : "Đang làm";
   const progress = state.steps.length ? `<div class="segs" aria-hidden="true">${state.steps.map((_, index) =>
    `<i class="${index < state.complete ? "d" : state.active && index === state.complete ? "c" : ""}"></i>`).join("")}</div>` : "";
   const label = hl[idx];
   label.className = `lbl g${Math.floor(idx / 3)}${!state.active && !state.done ? " quiet" : ""}`;
   label.innerHTML = `<div class="lt"><span>${esc(name)}</span><span class="st">${status}</span></div>${progress}`;
   bub[idx].textContent = state.active ? tasks.get(state.task)?.t || "Đang làm việc" : "";
  }
  $("ch-run").textContent = working + " đang làm";
  $("ch-wait").textContent = wait + " chờ duyệt";
  hallL.innerHTML = `<span class="nb">HQ</span><span>Ngọ Môn Huế · Tòa duyệt</span><span class="st">${wait} CHỜ DUYỆT</span>`;
  if (selectedHouse) renderHouse(selectedHouse);
  if (still && box.getClientRects().length) step();
 }
 // nhóm phòng (chú giải)
 const LMN={"truong-phong": "Cột cờ Hà Nội", "qa-cham-bai": "Văn Miếu", "thu-thu-thuong-hieu": "Tháp Bà Ponagar", "nghien-cuu": "Vịnh Hạ Long", "chien-luoc-campaign": "Cầu Vàng", "y-tuong-sang-tao": "Phố đèn lồng Hội An", "phong-noi-dung": "Nhà hát Lớn", "phong-kv": "Chùa Cầu", "phong-video": "Cầu Rồng", "ads": "Landmark 81", "phan-tich-du-lieu": "Bitexco", "automation-sheets": "Cầu Long Biên"};
 const GROUPS=[["Management","Điều hành & kiểm duyệt",[0,1,2]],["Planning","Nghiên cứu & ý tưởng",[3,4,5]],["Production","Sản xuất nội dung",[6,7,8]],["Growth","Quảng cáo & dữ liệu",[9,10,11]]];
 $("leg").innerHTML=GROUPS.map(([n,sub,ids],k)=>`<div class="lan g${k}"><button class="lanb" aria-expanded="false"><svg class="drum" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="currentColor"/><circle cx="20" cy="20" r="15.5" fill="none" stroke="#f3e6c8" stroke-width="1.2" stroke-dasharray="2 2"/><circle cx="20" cy="20" r="11.5" fill="none" stroke="#f3e6c8" stroke-width="1"/><path fill="#f3e6c8" d="M20 9l1.4 7.2L27.8 13l-4.6 5.6 7.3.5-7.1 2.2 5.4 5-6.9-2.4.9 7.3-3.4-6.5-3.4 6.5.9-7.3-6.9 2.4 5.4-5-7.1-2.2 7.3-.5L12.2 13l6.4 3.2z"/></svg><span class="lt1">${n}</span><span class="lt2">${sub}</span></button><div class="lanm">${ids.map(i=>{const h=houses[i];return `<button data-h="${i}"><b class="num">${String(i+1).padStart(2,"0")}</b><span>${esc(LMN[h.id]||"")}<small>${esc(h.name)}</small></span></button>`}).join("")}</div></div>`).join("")+`<div class="lan hq"><button class="lanb" data-hq="1"><svg class="drum" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="currentColor"/><circle cx="20" cy="20" r="15.5" fill="none" stroke="#f3e6c8" stroke-width="1.2" stroke-dasharray="2 2"/><circle cx="20" cy="20" r="11.5" fill="none" stroke="#f3e6c8" stroke-width="1"/><path fill="#f3e6c8" d="M20 9l1.4 7.2L27.8 13l-4.6 5.6 7.3.5-7.1 2.2 5.4 5-6.9-2.4.9 7.3-3.4-6.5-3.4 6.5.9-7.3-6.9 2.4 5.4-5-7.1-2.2 7.3-.5L12.2 13l6.4 3.2z"/></svg><span class="lt1">HQ</span><span class="lt2">Ngọ Môn Huế · duyệt bài</span></button></div>`;
 function closeGroup(group) {
  group.classList.remove("open");
  group.querySelector(".lanb").setAttribute("aria-expanded", "false");
 }
 $("leg").addEventListener("click", event => {
  const item = event.target.closest("[data-h]");
  const button = event.target.closest(".lanb");
  if (item) {
   const group = item.closest(".lan");
   focusHouse(houses[Number(item.dataset.h)]);
   closeGroup(group);
   group.querySelector(".lanb").focus();
   return;
  }
  if (!button) return;
  const group = button.parentElement;
  const open = !group.classList.contains("open");
  $("leg").querySelectorAll(".lan.open").forEach(closeGroup);
  if (button.hasAttribute("data-hq")) {
   flyTo(new T.Vector3(hall.position.x+14,24,hall.position.z+30),hall.position);
  } else if (open) {
   group.classList.add("open");
   button.setAttribute("aria-expanded", "true");
  }
 });
 $("leg").addEventListener("keydown", event => {
  const group = event.target.closest(".lan.open");
  if (group && event.key === "Escape") {
   closeGroup(group);
   group.querySelector(".lanb").focus();
  }
 });
 document.addEventListener("click", event => {
  if (!event.target.closest(".lan")) $("leg").querySelectorAll(".lan.open").forEach(closeGroup);
 });
 // thanh công cụ
 let fly=null;const flyTo=(pos,tgt)=>{
  if (still) { cam.position.copy(pos); ctl.target.copy(tgt); step(); return; }
  fly={p:pos.clone(),t:tgt.clone()};
 };
 $("tb-rot").addEventListener("click",e=>{if(!ctl)return;ctl.autoRotate=!ctl.autoRotate;e.target.textContent=ctl.autoRotate?"Dừng xoay":"Tự xoay";});
 $("tb-all").addEventListener("click",()=>{flyTo(new T.Vector3(70,150,110),new T.Vector3(0,0,-4));selectedHouse=null;$("pan").hidden=true;});
 let night=false;$("tb-night").addEventListener("click",e=>{night=!night;box.classList.toggle("night",night);e.target.textContent=night?"Sáng":"Tối";hemi.intensity=night?.25:.55;sun.intensity=night?.2:.9;lampMat.emissive.setHex(night?0xfff0b0:0);if(still)requestDraw();});
 const setFull=on=>{box.classList.toggle("full",on);document.body.style.overflow=on?"hidden":"";$("tb-fs").textContent=on?"Thoát toàn màn hình":"Toàn màn hình";requestAnimationFrame(size);};
 $("tb-fs").addEventListener("click",()=>setFull(!box.classList.contains("full")));
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&box.classList.contains("full"))setFull(false);});
 async function openReview() {
  if (box.classList.contains("full")) { box.classList.remove("full"); document.body.style.overflow = ""; }
  onReview();
 }
 // bấm vào nhà
 const ray=new T.Raycaster(),mp=new T.Vector2();let down=null;
 r.domElement.addEventListener("pointerdown",e=>{down=[e.clientX,e.clientY];if(ctl)ctl.autoRotate=false;$("tb-rot").textContent="Tự xoay";});
 r.domElement.addEventListener("contextmenu",e=>e.preventDefault());
 if(ctl){
  r.domElement.addEventListener("wheel",e=>{e.preventDefault();e.stopImmediatePropagation();fly=null;ctl.autoRotate=false;$("tb-rot").textContent="Tự xoay";
   const off=cam.position.clone().sub(ctl.target);
   const dy=e.deltaMode===1?e.deltaY*16:e.deltaY,dx=e.deltaMode===1?e.deltaX*16:e.deltaX;
   // Chuột có bánh cuộn: bước nhảy lớn, theo dòng, không có cuộn ngang → zoom. Trackpad giữ cử chỉ cũ.
   const isMouse=e.deltaMode===1||(dx===0&&Math.abs(dy)>=40&&Math.abs(dy-Math.round(dy))<1e-6&&Math.abs(dy)%1===0&&!e.ctrlKey&&(Math.abs(dy)%100===0||Math.abs(dy)%120===0||Math.abs(dy)%53===0||Math.abs(dy)>=100));
   if(isMouse){const k=Math.exp(Math.sign(dy)*Math.min(Math.abs(dy),120)*.0035);off.setLength(Math.max(ctl.minDistance,Math.min(ctl.maxDistance,off.length()*k)));}
   else if(e.ctrlKey){const k=Math.exp(dy*.01);off.setLength(Math.max(ctl.minDistance,Math.min(ctl.maxDistance,off.length()*k)));}
   else{const sp=new T.Spherical().setFromVector3(off);sp.theta+=dx*.004;sp.phi=Math.max(.15,Math.min(ctl.maxPolarAngle,sp.phi+dy*.003));off.setFromSpherical(sp);}
   cam.position.copy(ctl.target).add(off);ctl.update();},{passive:false,capture:true});}
 r.domElement.addEventListener("pointerup",e=>{if(e.button!==0||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;const rc=r.domElement.getBoundingClientRect();mp.set((e.clientX-rc.left)/rc.width*2-1,-(e.clientY-rc.top)/rc.height*2+1);ray.setFromCamera(mp,cam);
  const hit=ray.intersectObjects([...houses.map(h=>h.g),hall],true)[0];if(!hit)return;let o=hit.object;while(o.parent&&o.parent!==sc)o=o.parent;
  if(o===hall){flyTo(new T.Vector3(hall.position.x+14,24,hall.position.z+30),hall.position);openReview();return;}
  const h=houses.find(x=>x.g===o);if(h)focusHouse(h);});
 function focusHouse(h) {
  selectedHouse = h;
  flyTo(new T.Vector3(h.x+10,h.smokeY+8,h.z+20),new T.Vector3(h.x,2,h.z));
  renderHouse(h);
 }
 function renderHouse(h) {
  const state = roomState(h.id);
  const task = tasks.get(state.task);
  const panel = $("pan");
  panel.hidden = false;
  panel.innerHTML = `<h3>${esc(h.name)}</h3>
   <p>${state.done ? "Đã xong việc" : state.active ? "Đang làm việc" : "Đang rảnh"}${task ? " · " + esc(task.t) : ""}</p>
   ${state.steps.length ? `<ol>${state.steps.map((step, index) =>
    `<li${state.active && index === state.complete ? ' aria-current="step"' : ""}>${index < state.complete ? "✓ " : ""}${esc(step)}</li>`).join("")}</ol>` : ""}
   <button class="btn" id="pan-x">Đóng</button>`;
  $("pan-x").onclick = () => {
   selectedHouse = null;
   panel.hidden = true;
   flyTo(HOME,new T.Vector3(2,0,-30));
  };
 }
 const v=new T.Vector3();
 function place(d,pos,y){const W=box.clientWidth,H=box.clientHeight;v.copy(pos);v.y=y;v.project(cam);const vis=v.z<1&&Math.abs(v.x)<1.05&&Math.abs(v.y)<1.05;d.style.display=vis&&d.textContent?"":"none";d.style.left=((v.x+1)/2*W)+"px";d.style.top=((1-v.y)/2*H)+"px";}
 const size=()=>{const W=box.clientWidth,H=box.clientHeight;if(!W||!H)return;r.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(4e6/(W*H))));r.setSize(W,H,false);cam.aspect=W/H;cam.fov=W/H<1?Math.min(58,32/Math.max(W/H,.55)):32;cam.updateProjectionMatrix();};
 new ResizeObserver(() => {
  size();
  if (still && box.getClientRects().length) step();
 }).observe(box);
 size();
 const clock=new T.Clock();
 function step(){const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime;
  if(fly&&ctl){cam.position.lerp(fly.p,Math.min(1,dt*3));ctl.target.lerp(fly.t,Math.min(1,dt*3));if(cam.position.distanceTo(fly.p)<.3)fly=null;}
  for(const b of bots){const p=b.g.position;let walk=false;
   if(b.path.length){const d=v.subVectors(b.path[0],p);d.y=0;const dist=d.length();
    if(dist>.08){walk=true;d.normalize();const sp=b.moto?14:b.on?4.2:2.2;p.x+=d.x*Math.min(dist,sp*dt);p.z+=d.z*Math.min(dist,sp*dt);let dr=Math.atan2(d.x,d.z)-b.g.rotation.y;dr=Math.atan2(Math.sin(dr),Math.cos(dr));b.g.rotation.y+=dr*Math.min(1,dt*10);}
    else{b.path.shift();if(!b.path.length){if(b.on)b.atDesk=true;else if(Math.random()<.4)b.hop=1;}}}
   else if(b.on){if(!b.atDesk)goDesk(b);let dr=Math.PI-b.g.rotation.y;dr=Math.atan2(Math.sin(dr),Math.cos(dr));b.g.rotation.y+=dr*Math.min(1,dt*6);}
   else{b.wait-=dt;if(b.wait<=0){wander(b);b.wait=2.5+Math.random()*5;}}
   const s=walk?Math.sin(t*11+b.phase):0;b.legs[0].rotation.x=s*.7;b.legs[1].rotation.x=-s*.7;
   const typing=b.on&&!walk&&!b.path.length,ty=typing?Math.sin(t*16+b.phase)*.22:0;
   b.arms[0].rotation.x=walk?-s*.6:typing?-1.2+ty:0;b.arms[1].rotation.x=walk?s*.6:typing?-1.2-ty:0;
   b.bike.visible=!!(b.moto&&walk);b.arms[0].rotation.z=b.hop>0?-2.6:0;b.arms[1].rotation.z=b.hop>0?2.6:0;
   let y=walk?Math.abs(s)*.18:Math.max(0,Math.sin(t*2+b.phase))*.04;if(b.hop>0){b.hop-=dt*1.3;y+=Math.sin(Math.min(1,1-b.hop)*Math.PI)*.7;}p.y=y;
   b.head.rotation.y=typing?0:Math.sin(t*.6+b.phase)*.4;b.head.rotation.z=walk?s*.08:Math.sin(t*1.4+b.phase)*.05;
   b.h.smoke.forEach((o,k)=>{const f=((t*.4+k/4+b.phase)%1);o.position.set(Math.cos(k*1.6+t)*1.6,b.h.smokeY+.5+f*2.5,Math.sin(k*1.6+t)*1.6);o.rotation.y=t*2;o.material.opacity=b.on?(1-f):0;});
   place(hl[b.h.idx],b.h.top,b.h.top.y);
   place(bub[b.h.idx],p,3.9);}
  place(hallL,hall.position,11);water.position.y=.06+Math.sin(t*1.5)*.02;star.rotation.y=t;boats.forEach((o,k)=>{o.position.y=(o.parent===sc?-.75:-.6)+Math.sin(t*1.6+k)*.08;o.rotation.z=Math.sin(t*1.2+k)*.05;});
  if(ctl){ctl.target.x=Math.max(-45,Math.min(45,ctl.target.x));ctl.target.z=Math.max(-90,Math.min(80,ctl.target.z));ctl.target.y=0;ctl.update();}r.render(sc,cam);}
 if (still) {
  $("tb-rot").hidden = true;
  // OrbitControls emits change during updates. Draw separately to avoid re-entry.
  ctl.addEventListener("change", () => {
   if (box.getClientRects().length) requestDraw();
  });
 } else {
  r.setAnimationLoop(() => { if (box.getClientRects().length) step(); });
 }
 let drawPending = false;
 function requestDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => { step(); drawPending = false; });
 }
 return { sync };
}
