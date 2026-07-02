/* =============================================================
   The Solid State · Interactive 3D Lab
   Shared Three.js engine + all topic builders + page wiring.
   Used by chapters/*.html (single-topic pages) and index.html (showcase).
   ============================================================= */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

/* ---------------- shared visual helpers ---------------- */
/* Textbook (TN XII) colour scheme: cations/atoms = pink, anions = green,
   centred atoms = peach, Fe³⁺ = orange, so the app matches the book's figures. */
export const COL = { A:0xe5459b, B:0xf0a06a, C:0xffd166, edge:0x8fd4ff, void:0x5ef2a0,
  cation:0xe5459b, anion:0x5fb85a, green:0x5fb85a, pink:0xe5459b, fe3:0xf0891f, cellFace:0x63b95e, danger:0xff4d6d };

let glowTex=null;
function glowTexture(){
  if(glowTex) return glowTex;
  const c=document.createElement('canvas'); c.width=c.height=128;
  const x=c.getContext('2d'); const g=x.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.25,'rgba(255,255,255,.55)');
  g.addColorStop(.55,'rgba(255,255,255,.12)'); g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=g; x.fillRect(0,0,128,128);
  glowTex=new THREE.CanvasTexture(c); return glowTex;
}
function glow(colorHex, size){
  const m=new THREE.SpriteMaterial({ map:glowTexture(), color:colorHex, transparent:true,
    blending:THREE.AdditiveBlending, depthWrite:false, opacity:.9 });
  const s=new THREE.Sprite(m); s.scale.setScalar(size); return s;
}
function atom(r, colorHex, opts={}){
  const grp=new THREE.Group();
  const geo=new THREE.SphereGeometry(r,40,40);
  const mat=new THREE.MeshPhysicalMaterial({ color:colorHex, roughness:0.22, metalness:0.0,
    clearcoat:0.9, clearcoatRoughness:0.25, emissive:new THREE.Color(colorHex).multiplyScalar(0.18),
    transparent: opts.opacity!=null, opacity: opts.opacity!=null?opts.opacity:1 });
  if(opts.clip){ mat.clippingPlanes=opts.clip; mat.clipIntersection=false; mat.side=THREE.DoubleSide; }
  const mesh=new THREE.Mesh(geo,mat); grp.add(mesh); grp.userData.mesh=mesh;
  if(opts.glow!==false){ const gl=glow(colorHex, r*2.4); gl.material.opacity=opts.glowOpacity!=null?opts.glowOpacity:0.6; grp.add(gl); grp.userData.glow=gl; }
  return grp;
}
/* a SOLID clipped sphere: sphere clipped by `planes` + flat cap disks filling each cut face,
   so it reads as a solid capped ball (eighth / half sphere) instead of a hollow shell.
   Call grp.userData.updateCaps() after changing any plane constant (for animated cuts). */
function cappedAtom(r, colorHex, center, planes){
  const grp=new THREE.Group();
  const col=new THREE.Color(colorHex);
  const smat=new THREE.MeshPhysicalMaterial({ color:colorHex, roughness:0.24, metalness:0.0, clearcoat:0.5,
    clearcoatRoughness:0.35, emissive:col.clone().multiplyScalar(0.16),
    clippingPlanes:planes, clipIntersection:false, side:THREE.DoubleSide });
  const sph=new THREE.Mesh(new THREE.SphereGeometry(r,32,32), smat); sph.position.copy(center); grp.add(sph);
  const caps=[];
  for(const pl of planes){
    const others=planes.filter(p=>p!==pl);
    const cmat=new THREE.MeshStandardMaterial({ color:colorHex, roughness:0.5, metalness:0.0,
      emissive:col.clone().multiplyScalar(0.12), clippingPlanes:others, clipIntersection:false, side:THREE.DoubleSide });
    const cap=new THREE.Mesh(new THREE.CircleGeometry(1,36), cmat);
    cap.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), pl.normal.clone().normalize());
    cap.visible=false; grp.add(cap); caps.push({cap,pl});
  }
  function update(){
    let culled=false;
    for(const {pl} of caps){ if(pl.distanceToPoint(center) <= -r){ culled=true; break; } }
    for(const {cap,pl} of caps){
      if(culled){ cap.visible=false; continue; }
      const dist=pl.distanceToPoint(center);
      if(dist>-r+1e-4 && dist<r-1e-4){ cap.visible=true;
        const cr=Math.sqrt(Math.max(0,r*r-dist*dist)); cap.scale.set(cr,cr,1);
        cap.position.copy(center).addScaledVector(pl.normal,-dist);
      } else cap.visible=false;
    }
  }
  update(); grp.userData.updateCaps=update; return grp;
}

function bond(a,b,colorHex,rad=0.05){
  const dir=new THREE.Vector3().subVectors(b,a); const len=dir.length();
  const geo=new THREE.CylinderGeometry(rad,rad,len,12);
  const mat=new THREE.MeshStandardMaterial({color:colorHex,emissive:new THREE.Color(colorHex).multiplyScalar(0.25),roughness:.4,transparent:true,opacity:.55});
  const m=new THREE.Mesh(geo,mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir.clone().normalize());
  return m;
}
function dashedLine(a,b,colorHex){
  const g=new THREE.BufferGeometry().setFromPoints([a,b]);
  const m=new THREE.LineDashedMaterial({color:colorHex,dashSize:0.18,gapSize:0.12,transparent:true,opacity:.8});
  const l=new THREE.Line(g,m); l.computeLineDistances(); return l;
}
function boxEdges(sx,sy,sz,colorHex,opacity=0.85){
  const g=new THREE.BoxGeometry(sx,sy,sz); const e=new THREE.EdgesGeometry(g);
  const m=new THREE.LineSegments(e,new THREE.LineBasicMaterial({color:colorHex,transparent:true,opacity}));
  g.dispose(); return m;
}
function textSprite(text,opts={}){
  const fs=opts.fs||52; const pad=18; const c=document.createElement('canvas'); const x=c.getContext('2d');
  x.font=`600 ${fs}px Outfit, sans-serif`; const w=x.measureText(text).width;
  c.width=w+pad*2; c.height=fs+pad*2;
  x.font=`600 ${fs}px Outfit, sans-serif`; x.textBaseline='middle';
  if(opts.bg){ x.fillStyle=opts.bg; const r=14; const W=c.width,H=c.height;
    x.beginPath(); x.moveTo(r,0); x.arcTo(W,0,W,H,r); x.arcTo(W,H,0,H,r); x.arcTo(0,H,0,0,r); x.arcTo(0,0,W,0,r); x.fill(); }
  x.fillStyle=opts.color||'#eaf2ff'; x.fillText(text,pad,c.height/2);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace;
  const m=new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,depthTest:opts.depthTest!==false});
  const s=new THREE.Sprite(m); const sc=opts.scale||0.5; s.scale.set(sc*c.width/c.height, sc, 1);
  s.userData.isLabel=true; return s;
}
function disposeGroup(g){
  g.traverse(o=>{ if(o.geometry)o.geometry.dispose();
    if(o.material){ (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>{ if(m.map)m.map.dispose(); m.dispose(); }); } });
}
function clearGroup(g){ for(let i=g.children.length-1;i>=0;i--){ const c=g.children[i]; disposeGroup(c); g.remove(c);} }
function setReadout(id,val){ const el=document.querySelector(`[data-readout="${id}"]`); if(el) el.textContent=val; }

/* ---------------- SVG icons ---------------- */
const ICON = {
  intro:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z"/><circle cx="17.5" cy="17.5" r="3.5"/>',
  lattice:'<path d="M4 8 12 4l8 4-8 4z"/><path d="M4 8v8l8 4 8-4V8" opacity=".6"/><path d="M12 12v8" opacity=".6"/>',
  systems:'<rect x="4" y="6" width="12" height="12" rx="1"/><path d="M16 6l4-2v12l-4 2M16 18l4 2" opacity=".6"/>',
  cubic:'<circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><circle cx="12" cy="12" r="2"/>',
  build:'<path d="M5 8l7-4 7 4v8l-7 4-7-4z"/><path d="M5 8l7 4 7-4M12 12v8" opacity=".5"/><path d="M2 15l20-6" stroke-dasharray="2 2"/>',
  packing:'<circle cx="8" cy="8" r="4"/><circle cx="16" cy="8" r="4"/><circle cx="12" cy="15" r="4"/>',
  close:'<ellipse cx="12" cy="6" rx="8" ry="3"/><ellipse cx="12" cy="12" rx="8" ry="3" opacity=".7"/><ellipse cx="12" cy="18" rx="8" ry="3" opacity=".4"/>',
  voids:'<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><circle cx="12" cy="16" r="3"/><path d="M12 11l-3 4 6 0z" fill="currentColor" opacity=".5"/>',
  radius:'<circle cx="12" cy="12" r="9" opacity=".5"/><circle cx="12" cy="12" r="3.5"/><path d="M12 12l8 0"/>',
  density:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M5 9h14M5 15h14" opacity=".6"/>',
  defects:'<circle cx="6" cy="6" r="1.7"/><circle cx="12" cy="6" r="1.7"/><circle cx="18" cy="6" r="1.7"/><circle cx="6" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/><circle cx="6" cy="18" r="1.7"/><circle cx="12" cy="18" r="1.7"/><circle cx="18" cy="18" r="1.7"/>'
};
export { ICON };

/* ============================ TOPIC MODULES ============================ */
export const TOPICS = [];

/* 1. Crystalline vs Amorphous */
TOPICS.push({
  id:'intro', num:1, file:'01-types-of-solids.html', short:'Types of Solids', name:'Crystalline vs Amorphous', icon:ICON.intro,
  blurb:'Order vs disorder — morph a perfect crystal into an amorphous solid.',
  info:()=>({tag:'Introduction', title:'Crystalline vs Amorphous Solids',
    html:`<p>A <b>solid</b> has a definite shape and volume because its particles are tightly packed. Based on the arrangement of particles, solids are of two types.</p>
    <div class="fact"><span class="k">Crystalline</span><span>Long-range, ordered, repeating arrangement. Sharp melting point, anisotropic, true solids (e.g. NaCl, diamond, quartz).</span></div>
    <div class="fact"><span class="k">Amorphous</span><span>Short-range order only — particles are randomly arranged. No sharp melting point, isotropic, "pseudo-solids" (e.g. glass, rubber, plastic).</span></div>
    <p>Drag the <b>Order</b> slider to morph between a perfectly ordered crystal and a disordered amorphous solid, and watch the long-range order appear and disappear.</p>`}),
  build(){
    const group=new THREE.Group();
    const N=4, spacing=1.6, n=N*N*N, atoms=[], home=[], rand=[];
    for(let i=0;i<N;i++)for(let j=0;j<N;j++)for(let k=0;k<N;k++){
      const off=(N-1)/2;
      const hx=(i-off)*spacing, hy=(j-off)*spacing, hz=(k-off)*spacing;
      const a=atom(0.34, (i+j+k)%2? COL.A:COL.green, {glowOpacity:0.45});
      a.position.set(hx,hy,hz); group.add(a); atoms.push(a);
      home.push(new THREE.Vector3(hx,hy,hz));
      rand.push(new THREE.Vector3(hx+(Math.random()-.5)*1.5, hy+(Math.random()-.5)*1.5, hz+(Math.random()-.5)*1.5));
    }
    let phase=0; const st={order:1};
    function apply(){ for(let i=0;i<n;i++){ atoms[i].position.lerpVectors(rand[i], home[i], st.order); } }
    apply();
    return { group, camera:{pos:[8,6,11],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Particle arrangement'},
        {type:'slider',id:'order',label:'Order ( amorphous → crystalline )',min:0,max:1,step:0.01,value:1},
        {type:'seg',id:'preset',label:'Quick set',options:[['c','Crystalline'],['a','Amorphous']],value:'c'},
        {type:'readout',id:'state',label:'State'},
      ],
      sync(){ setReadout('state', st.order>0.8?'Crystalline (ordered)':st.order<0.25?'Amorphous (disordered)':'Transitioning…'); },
      onControl(id,v){
        if(id==='order'){ st.order=v; apply(); this.sync(); }
        if(id==='preset'){ st.order=(v==='c')?1:0; apply(); this.sync(); return {set:{order:st.order}}; }
      },
      update(){ phase+=0.01; if(st.order<1){ for(let i=0;i<n;i++){ const w=(1-st.order);
        atoms[i].position.x+=Math.sin(phase*2+i)*0.0015*w; atoms[i].position.y+=Math.cos(phase*1.7+i)*0.0015*w; } } }
    };
  }
});

/* 2. Crystal Lattice & Unit Cell */
TOPICS.push({
  id:'lattice', num:2, file:'02-lattice-unit-cell.html', short:'Lattice & Unit Cell', name:'Crystal Lattice & Unit Cell', icon:ICON.lattice,
  blurb:'See how a single unit cell repeats to build an entire crystal.',
  info:()=>({tag:'Building Block', title:'Crystal Lattice & Unit Cell',
    html:`<p>A <b>crystal lattice</b> is the regular 3D arrangement of points (lattice points) representing the positions of constituent particles.</p>
    <p>The <b>unit cell</b> is the smallest repeating portion of the lattice that, when stacked in 3D, reproduces the entire crystal.</p>
    <div class="fact"><span class="k">a, b, c</span><span>Edge lengths of the unit cell.</span></div>
    <div class="fact"><span class="k">α, β, γ</span><span>Angles between the edges.</span></div>
    <p>Use the slider to grow the lattice from a single highlighted unit cell into a full crystal, showing how one block repeats in all directions.</p>`}),
  build(){
    const group=new THREE.Group(); const lat=new THREE.Group(); group.add(lat);
    const sp=1.6; const st={size:1, asize:0.33};
    function rebuild(){
      clearGroup(lat); const N=st.size; const off=(N)/2*sp - sp/2; const r=st.asize*sp/2;
      for(let i=0;i<=N;i++)for(let j=0;j<=N;j++)for(let k=0;k<=N;k++){
        const a=atom(r,COL.A,{glowOpacity:0.4}); a.position.set(i*sp-off, j*sp-off, k*sp-off); lat.add(a);
      }
      for(let i=0;i<=N;i++)for(let j=0;j<=N;j++)for(let k=0;k<=N;k++){
        const p=new THREE.Vector3(i*sp-off,j*sp-off,k*sp-off);
        if(i<N) lat.add(bond(p,new THREE.Vector3((i+1)*sp-off,j*sp-off,k*sp-off),COL.edge,0.025));
        if(j<N) lat.add(bond(p,new THREE.Vector3(i*sp-off,(j+1)*sp-off,k*sp-off),COL.edge,0.025));
        if(k<N) lat.add(bond(p,new THREE.Vector3(i*sp-off,j*sp-off,(k+1)*sp-off),COL.edge,0.025));
      }
      const box=boxEdges(sp,sp,sp,COL.C,1); const c0=-off+sp/2; box.position.set(c0,c0,c0); lat.add(box);
      const face=new THREE.Mesh(new THREE.BoxGeometry(sp,sp,sp), new THREE.MeshBasicMaterial({color:COL.C,transparent:true,opacity:0.07}));
      face.position.copy(box.position); lat.add(face);
      const lbl=textSprite('Unit cell',{color:'#ffd166',scale:0.55}); lbl.position.set(c0,c0+sp*0.85,c0); lat.add(lbl);
      setReadout('count', N*N*N+' unit cells');
    }
    rebuild();
    return { group, camera:{pos:[7,6,9],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Repeat the unit cell'},
        {type:'slider',id:'size',label:'Lattice size (cells per edge)',min:1,max:4,step:1,value:1},
        {type:'slider',id:'asize',label:'Atom size ( × touching )',min:0.15,max:1,step:0.01,value:0.33},
        {type:'readout',id:'count',label:'Total'},
      ],
      sync(){ setReadout('count', st.size**3+' unit cells'); },
      onControl(id,v){ if(id==='size'){ st.size=Math.round(v); rebuild(); } else if(id==='asize'){ st.asize=v; rebuild(); } }
    };
  }
});

/* 3. Seven Crystal Systems */
TOPICS.push({
  id:'systems', num:3, file:'03-crystal-systems.html', short:'7 Crystal Systems', name:'The Seven Crystal Systems', icon:ICON.systems,
  blurb:'Morph the unit cell through all 7 systems with live edges & angles.',
  info:()=>({tag:'Classification', title:'The Seven Crystal Systems',
    html:`<p>All crystals fall into <b>seven crystal systems</b> based on their edge lengths (a, b, c) and angles (α, β, γ). These give rise to the <b>14 Bravais lattices</b>.</p>
    <ul>
      <li><b>Cubic</b> — a=b=c, all 90°</li>
      <li><b>Tetragonal</b> — a=b≠c, all 90°</li>
      <li><b>Orthorhombic</b> — a≠b≠c, all 90°</li>
      <li><b>Hexagonal</b> — a=b≠c, 90°,90°,120°</li>
      <li><b>Rhombohedral</b> — a=b=c, angles equal ≠90°</li>
      <li><b>Monoclinic</b> — a≠b≠c, two 90° + one ≠90°</li>
      <li><b>Triclinic</b> — a≠b≠c, all angles ≠90°</li>
    </ul>
    <p>Pick a system to morph the cell, or drag the sliders to explore freely.</p>`}),
  build(){
    const group=new THREE.Group(); const cell=new THREE.Group(); group.add(cell);
    const st={a:3,b:3,c:3,al:90,be:90,ga:90, hex:false};
    function vectors(){
      const a=st.a,b=st.b,c=st.c, al=st.al*Math.PI/180, be=st.be*Math.PI/180, ga=st.ga*Math.PI/180;
      const A=new THREE.Vector3(a,0,0);
      const B=new THREE.Vector3(b*Math.cos(ga), b*Math.sin(ga), 0);
      const cx=c*Math.cos(be);
      const cy=c*(Math.cos(al)-Math.cos(be)*Math.cos(ga))/Math.sin(ga);
      const cz=Math.sqrt(Math.max(0.0001,c*c-cx*cx-cy*cy));
      return {A,B,C:new THREE.Vector3(cx,cy,cz)};
    }
    // hexagonal system → draw the conventional hexagonal prism (6 top + 6 bottom + 2 face-centres + 3 interior)
    function buildHex(){
      const R=1.95, Hh=2.15;
      const geo=new THREE.CylinderGeometry(R,R,2*Hh,6);
      cell.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color:COL.cellFace,transparent:true,opacity:0.16,side:THREE.DoubleSide,roughness:0.6})));
      cell.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({color:COL.edge,transparent:true,opacity:0.8})));
      for(let i=0;i<6;i++){ const th=i*Math.PI/3, x=R*Math.sin(th), z=R*Math.cos(th);
        [Hh,-Hh].forEach(y=>{ const a=atom(0.34,COL.A,{glowOpacity:0.5}); a.position.set(x,y,z); cell.add(a); }); }
      [Hh,-Hh].forEach(y=>{ const a=atom(0.34,COL.A,{glowOpacity:0.5}); a.position.set(0,y,0); cell.add(a); });   // top & bottom face centres
      for(let k=0;k<3;k++){ const th=k*2*Math.PI/3+Math.PI/6, ri=R*0.55;                                        // 3 interior atoms
        const a=atom(0.34,COL.A,{glowOpacity:0.5}); a.position.set(ri*Math.sin(th),0,ri*Math.cos(th)); cell.add(a); }
      setReadout('dims','a = b ≠ c'); setReadout('angs','α = β = 90°, γ = 120°');
    }
    function rebuild(){
      clearGroup(cell);
      if(st.hex){ buildHex(); return; }
      const {A,B,C}=vectors(); const O=new THREE.Vector3(0,0,0);
      const verts=[O,A,B,C,A.clone().add(B),A.clone().add(C),B.clone().add(C),A.clone().add(B).clone().add(C)];
      const ctr=A.clone().add(B).add(C).multiplyScalar(0.5);
      const cv=verts.map(v=>v.clone().sub(ctr));
      // green translucent faces (6 quads of the parallelepiped)
      const quads=[[0,1,4,2],[3,5,7,6],[0,1,5,3],[2,4,7,6],[0,2,6,3],[1,4,7,5]];
      const fpos=[]; quads.forEach(q=>{ const p=[cv[q[0]],cv[q[1]],cv[q[2]],cv[q[3]]];
        [[0,1,2],[0,2,3]].forEach(t=>t.forEach(ix=>fpos.push(p[ix].x,p[ix].y,p[ix].z))); });
      const fgeo=new THREE.BufferGeometry(); fgeo.setAttribute('position',new THREE.Float32BufferAttribute(fpos,3)); fgeo.computeVertexNormals();
      cell.add(new THREE.Mesh(fgeo, new THREE.MeshStandardMaterial({color:COL.cellFace,transparent:true,opacity:0.16,side:THREE.DoubleSide,roughness:0.6})));
      const edges=[[0,1],[0,2],[0,3],[1,4],[1,5],[2,4],[2,6],[3,5],[3,6],[4,7],[5,7],[6,7]];
      edges.forEach(([i,j])=>{ cell.add(bond(cv[i],cv[j],COL.edge,0.04)); });
      cv.forEach(v=>{ const a=atom(0.32,COL.A,{glowOpacity:0.45}); a.position.copy(v); cell.add(a); });
      const oc=cv[0];
      [[cv[1],'a','#38e1ff'],[cv[2],'b','#ff5fa2'],[cv[3],'c','#ffd166']].forEach(([tip,name,col])=>{
        const l=textSprite(name,{color:col,scale:0.6});
        l.position.copy(oc).lerp(tip,0.5).add(new THREE.Vector3(0,0.25,0)); cell.add(l); });
      setReadout('dims',`a=${st.a.toFixed(1)} b=${st.b.toFixed(1)} c=${st.c.toFixed(1)}`);
      setReadout('angs',`α=${st.al.toFixed(0)}° β=${st.be.toFixed(0)}° γ=${st.ga.toFixed(0)}°`);
    }
    const PRE={
      cubic:{a:3,b:3,c:3,al:90,be:90,ga:90}, tetragonal:{a:3,b:3,c:4.5,al:90,be:90,ga:90},
      ortho:{a:2.4,b:3.2,c:4.4,al:90,be:90,ga:90}, hex:{a:3,b:3,c:4.5,al:90,be:90,ga:120},
      rhombo:{a:3.5,b:3.5,c:3.5,al:78,be:78,ga:78}, mono:{a:2.6,b:3.4,c:4.2,al:90,be:108,ga:90},
      tri:{a:2.6,b:3.3,c:4.1,al:78,be:96,ga:112}
    };
    rebuild();
    return { group, camera:{pos:[7,5,9],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Crystal system presets'},
        {type:'seg',id:'pre',label:'',options:[['cubic','Cubic'],['tetragonal','Tetragonal'],['ortho','Ortho.'],['hex','Hexagonal'],['rhombo','Rhombo.'],['mono','Mono.'],['tri','Triclinic']],value:'cubic'},
        {type:'heading',label:'Edge lengths'},
        {type:'slider',id:'a',label:'a',min:2,max:5,step:0.1,value:3},
        {type:'slider',id:'b',label:'b',min:2,max:5,step:0.1,value:3},
        {type:'slider',id:'c',label:'c',min:2,max:5,step:0.1,value:3},
        {type:'heading',label:'Angles'},
        {type:'slider',id:'al',label:'α',min:60,max:120,step:1,value:90},
        {type:'slider',id:'be',label:'β',min:60,max:120,step:1,value:90},
        {type:'slider',id:'ga',label:'γ',min:60,max:120,step:1,value:90},
        {type:'readout',id:'dims',label:'Edges'},
        {type:'readout',id:'angs',label:'Angles'},
      ],
      sync(){ rebuild(); },
      onControl(id,v){
        if(id==='pre'){ st.hex=(v==='hex'); Object.assign(st,PRE[v]); rebuild(); return {set:{a:st.a,b:st.b,c:st.c,al:st.al,be:st.be,ga:st.ga}}; }
        else { st.hex=false; st[id]=v; rebuild(); }
      }
    };
  }
});

/* 4. Cubic Unit Cells */
TOPICS.push({
  id:'cubic', num:4, file:'04-cubic-unit-cells.html', short:'Cubic Unit Cells', name:'Cubic Unit Cells: SC · BCC · FCC', icon:ICON.cubic,
  blurb:'Simple, body-centred & face-centred cells — count atoms & sharing.',
  info:()=>({tag:'Core Topic', title:'Cubic Unit Cells',
    html:`<p>Three cubic unit cells differ in where atoms sit. Each corner atom is shared by <b>8</b> cells, each face atom by <b>2</b>, and a body-centre atom belongs fully to <b>1</b> cell.</p>
    <div class="fact"><span class="k">Simple (SC)</span><span>8 corners → Z = 8×⅛ = <b>1</b>, CN = 6</span></div>
    <div class="fact"><span class="k">Body-Centred (BCC)</span><span>8 corners + 1 centre → Z = 1+1 = <b>2</b>, CN = 8</span></div>
    <div class="fact"><span class="k">Face-Centred (FCC)</span><span>8 corners + 6 faces → Z = 1+3 = <b>4</b>, CN = 12</span></div>
    <p>Turn on <b>"Show sharing"</b> to reveal how corner & face atoms are split between neighbouring cells.</p>`}),
  build(){
    const group=new THREE.Group(); const cellG=new THREE.Group(); group.add(cellG);
    const S=3.4, h=S/2; const st={type:'sc', cut:false, frac:0.55, share:false};
    const Zmap={sc:1,bcc:2,fcc:4}, CNmap={sc:6,bcc:8,fcc:12}, PE={sc:52.4,bcc:68.0,fcc:74.0};
    // six inward-facing planes that clip atoms to the cube → the textbook "cut section"
    const planes=[
      new THREE.Plane(new THREE.Vector3(-1,0,0),h), new THREE.Plane(new THREE.Vector3(1,0,0),h),
      new THREE.Plane(new THREE.Vector3(0,-1,0),h), new THREE.Plane(new THREE.Vector3(0,1,0),h),
      new THREE.Plane(new THREE.Vector3(0,0,-1),h), new THREE.Plane(new THREE.Vector3(0,0,1),h),
    ];
    function touchR(){ return st.type==='sc'? S/2 : st.type==='bcc'? Math.sqrt(3)*S/4 : Math.sqrt(2)*S/4; }
    function corners(){ const a=[]; for(const x of[-h,h])for(const y of[-h,h])for(const z of[-h,h])a.push(new THREE.Vector3(x,y,z)); return a; }
    function faces(){ return [ new THREE.Vector3(0,0,h),new THREE.Vector3(0,0,-h),new THREE.Vector3(0,h,0),new THREE.Vector3(0,-h,0),new THREE.Vector3(h,0,0),new THREE.Vector3(-h,0,0) ]; }
    function mk(r,color,pos,glowO){
      if(st.cut) return cappedAtom(r,color,pos.clone(),planes);
      const a=atom(r,color,{glowOpacity:glowO}); a.position.copy(pos); return a;
    }
    function rebuild(){
      clearGroup(cellG);
      if(st.share && !st.cut){
        for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
          if(dx===0&&dy===0&&dz===0) continue;
          const nb=boxEdges(S,S,S,0x4a5a82,0.28); nb.position.set(dx*S,dy*S,dz*S); cellG.add(nb);
        }
      }
      cellG.add(boxEdges(S,S,S,COL.edge,0.95));
      if(!st.cut){ const face=new THREE.Mesh(new THREE.BoxGeometry(S,S,S), new THREE.MeshBasicMaterial({color:COL.A,transparent:true,opacity:0.045})); cellG.add(face); }
      const r=st.frac*touchR();
      corners().forEach(p=>{ const a=mk(r,COL.green,p,0.5); cellG.add(a);
        if(st.share && !st.cut){ a.userData.mesh.material.transparent=true; a.userData.mesh.material.opacity=0.5; } });
      if(st.type==='bcc'){ const a=mk(r,COL.pink,new THREE.Vector3(0,0,0),0.6); cellG.add(a); }
      if(st.type==='fcc'){ faces().forEach(p=>{ const a=mk(r,COL.pink,p,0.55); cellG.add(a);
        if(st.share && !st.cut){ a.userData.mesh.material.transparent=true; a.userData.mesh.material.opacity=0.6; } }); }
      setReadout('z',`${Zmap[st.type]} atom${Zmap[st.type]>1?'s':''}`);
      setReadout('cn',`${CNmap[st.type]}`);
      setReadout('contrib', st.type==='sc'?'8 × ⅛ = 1' : st.type==='bcc'?'8 × ⅛ + 1 = 2' : '8 × ⅛ + 6 × ½ = 4');
      setReadout('fill', st.frac>=0.999 ? PE[st.type].toFixed(1)+' % (touching)' : (PE[st.type]*Math.pow(st.frac,3)).toFixed(1)+' %');
    }
    rebuild();
    return { group, camera:{pos:[6,5,8],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Unit cell type'},
        {type:'seg',id:'type',label:'',options:[['sc','Simple'],['bcc','Body-Centred'],['fcc','Face-Centred']],value:'sc'},
        {type:'heading',label:'Atom size & view'},
        {type:'slider',id:'frac',label:'Atom radius ( × touching )',min:0.3,max:1,step:0.01,value:0.55},
        {type:'toggle',id:'cut',label:'Cut section (space-filling)',value:false},
        {type:'toggle',id:'share',label:'Show sharing with neighbours',value:false},
        {type:'readout',id:'z',label:'Atoms per cell (Z)'},
        {type:'readout',id:'cn',label:'Coordination number'},
        {type:'readout',id:'contrib',label:'Contribution'},
        {type:'readout',id:'fill',label:'Space filled'},
      ],
      sync(){ rebuild(); },
      onControl(id,v){
        if(id==='type'){ st.type=v; rebuild(); }
        else if(id==='frac'){ st.frac=v; rebuild(); }
        else if(id==='cut'){ st.cut=v; if(v){ st.frac=1; rebuild(); return {set:{frac:1}}; } rebuild(); }
        else if(id==='share'){ st.share=v; rebuild(); }
      }
    };
  }
});

/* 4.5 Building a Unit Cell — the cutting animation */
TOPICS.push({
  id:'build', num:4.5, file:'04b-building-unit-cell.html', short:'Building a Unit Cell', name:'Building a Unit Cell — Cutting Animation', icon:ICON.build,
  blurb:'Watch six planes slice a 3×3×3 crystal down to a single simple-cubic unit cell.',
  info:()=>({tag:'How it is made', title:'Building a Unit Cell',
    html:`<p>Where does a unit cell come from? It is simply the smallest box you can cut out of the bulk crystal that still repeats to rebuild the whole thing.</p>
    <p>Here a <b>3×3×3 block of atoms</b> is sliced by <b>six planes</b> — one for each face of the central cube — in six steps.</p>
    <div class="fact"><span class="k">Watch</span><span>Everything outside the box is trimmed away. Only the eight <b>corner atoms</b> of the central cube survive — and each is sliced into a <b>⅛ sphere</b>.</span></div>
    <div class="fact"><span class="k">Result</span><span>8 corners × ⅛ = <b>1 atom per unit cell</b> — the simple-cubic unit cell.</span></div>
    <p>Use <b>Replay</b> to watch again, or drag <b>Scrub</b> to move through the six cuts yourself.</p>`}),
  build(){
    const group=new THREE.Group(); const world=new THREE.Group(); group.add(world);
    const sp=2.0, h=sp/2, r=sp/2;              // atoms touch along the edges (space-filling)
    const OPEN=100, D=0.9, intro=0.7, totalT=intro+6*D;
    // six inward-facing planes forming the central cube [-h,h]^3
    const planes=[
      new THREE.Plane(new THREE.Vector3(1,0,0),OPEN),  new THREE.Plane(new THREE.Vector3(-1,0,0),OPEN),
      new THREE.Plane(new THREE.Vector3(0,1,0),OPEN),  new THREE.Plane(new THREE.Vector3(0,-1,0),OPEN),
      new THREE.Plane(new THREE.Vector3(0,0,1),OPEN),  new THREE.Plane(new THREE.Vector3(0,0,-1),OPEN),
    ];
    const phaseOrder=[1,0,3,2,5,4];
    const phaseNames=['Cutting the right face','Cutting the left face','Cutting the back face','Cutting the front face','Cutting the top face','Cutting the bottom face'];
    // 4 x 4 x 4 = 64 atoms so the central unit cell sits exactly in the middle
    const coords=[-1.5*sp,-0.5*sp,0.5*sp,1.5*sp];
    const capUpd=[];
    coords.forEach(x=>coords.forEach(y=>coords.forEach(z=>{
      const corner = Math.abs(x)<sp && Math.abs(y)<sp && Math.abs(z)<sp;   // the 8 inner atoms → the unit cell
      const col = corner ? COL.A : 0x66799f;
      const a=cappedAtom(r,col,new THREE.Vector3(x,y,z),planes); world.add(a);
      capUpd.push(a.userData.updateCaps);
    })));
    const cube=boxEdges(sp,sp,sp,COL.C,1); world.add(cube);
    const blade=new THREE.Mesh(new THREE.PlaneGeometry(sp*3.4,sp*3.4),
      new THREE.MeshBasicMaterial({color:COL.void,transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false}));
    blade.visible=false; world.add(blade);
    const bladeEdge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(sp*3.4,sp*3.4)),
      new THREE.LineBasicMaterial({color:COL.void,transparent:true,opacity:0.7})); blade.add(bladeEdge);

    function ease(x){ return x<=0?0:x>=1?1:x*x*(3-2*x); }
    const st={start:null, manual:false, mlocal:0};
    function setPhase(local){
      const tp=local-intro; let active=-1, activeP=0;
      for(let k=0;k<6;k++){
        const pi=phaseOrder[k]; const s=k*D;
        let p; if(tp>=s+D) p=1; else if(tp<=s) p=0; else { p=ease((tp-s)/D); active=pi; activeP=p; }
        planes[pi].constant = OPEN + (h-OPEN)*p;
      }
      capUpd.forEach(fn=>fn());
      if(active>=0){ blade.visible=true; const n=planes[active].normal;
        blade.position.copy(n).multiplyScalar(-planes[active].constant);
        blade.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1), n.clone());
      } else blade.visible=false;
      const done=tp>=6*D;
      setReadout('phase', tp<0 ? 'The whole crystal (3×3×3)' : done ? 'Unit cell complete ✓' : (phaseNames[Math.min(5,Math.floor(tp/D))]));
      setReadout('result', done ? '8 × ⅛ = 1 atom / cell' : '—');
    }
    setPhase(0);
    return { group, camera:{pos:[7,6,9],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Cutting animation'},
        {type:'button',id:'replay',label:'▶ Replay the 6 cuts'},
        {type:'slider',id:'scrub',label:'Scrub through the cuts',min:0,max:100,step:1,value:0},
        {type:'readout',id:'phase',label:'Step'},
        {type:'readout',id:'result',label:'Atoms per cell'},
      ],
      sync(){ setPhase(0); },
      update(t){ let local; if(st.manual){ local=st.mlocal; } else { if(st.start==null) st.start=t; local=Math.min(t-st.start,totalT); } setPhase(local); },
      onControl(id,v){
        if(id==='replay'){ st.manual=false; st.start=null; return {set:{scrub:0}}; }
        else if(id==='scrub'){ st.manual=true; st.mlocal=(v/100)*totalT; }
      }
    };
  }
});

/* 5. Packing Efficiency */
TOPICS.push({
  id:'packing', num:5, file:'05-packing-efficiency.html', short:'Packing Efficiency', name:'Packing Efficiency', icon:ICON.packing,
  blurb:'Inflate spheres until they touch and watch efficiency hit 52% · 68% · 74%.',
  info:()=>({tag:'Space Filling', title:'Packing Efficiency',
    html:`<p><b>Packing efficiency</b> is the percentage of the unit cell volume actually occupied by spheres.</p>
    <div class="formula">P.E. = ( Z × ⁴⁄₃ π r³ ) / a³ × 100</div>
    <div class="fact"><span class="k">SC</span><span>atoms touch along the edge (a = 2r) → <b>52.4%</b></span></div>
    <div class="fact"><span class="k">BCC</span><span>touch along body diagonal (√3 a = 4r) → <b>68%</b></span></div>
    <div class="fact"><span class="k">FCC / HCP</span><span>touch along face diagonal (√2 a = 4r) → <b>74%</b></span></div>
    <p>Press <b>"Inflate to touch"</b> to grow the atoms until they kiss, and watch the efficiency climb to its theoretical value.</p>`}),
  build(){
    const group=new THREE.Group(); const cellG=new THREE.Group(); group.add(cellG);
    const S=3.4; const st={type:'fcc',fill:0.4,anim:false};
    const PE={sc:52.4,bcc:68.0,fcc:74.0};
    function touchR(){ if(st.type==='sc') return S/2; if(st.type==='bcc') return Math.sqrt(3)*S/4; return Math.sqrt(2)*S/4; }
    let nodes=[];
    function build(){
      clearGroup(cellG); nodes=[];
      cellG.add(boxEdges(S,S,S,COL.edge,0.9));
      const h=S/2; const cs=[];
      for(const x of[-h,h])for(const y of[-h,h])for(const z of[-h,h])cs.push([new THREE.Vector3(x,y,z),COL.green]);
      if(st.type==='bcc') cs.push([new THREE.Vector3(0,0,0),COL.pink]);
      if(st.type==='fcc'){ [[0,0,h],[0,0,-h],[0,h,0],[0,-h,0],[h,0,0],[-h,0,0]].forEach(c=>cs.push([new THREE.Vector3(...c),COL.pink])); }
      cs.forEach(([p,c])=>{ const a=atom(1,c,{glowOpacity:0.4}); a.position.copy(p); cellG.add(a); nodes.push(a); });
      updateR();
    }
    function updateR(){
      const r=st.fill*touchR(); nodes.forEach(a=>{ a.scale.setScalar(r); });
      const pct=(PE[st.type]*Math.pow(st.fill,3)).toFixed(1);
      setReadout('pe', pct+' %'); setReadout('max','at touch: '+PE[st.type].toFixed(1)+' %');
      setReadout('void',(100-parseFloat(pct)).toFixed(1)+' % empty');
    }
    build();
    return { group, camera:{pos:[6,5,8],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Lattice'},
        {type:'seg',id:'type',label:'',options:[['sc','SC'],['bcc','BCC'],['fcc','FCC']],value:'fcc'},
        {type:'heading',label:'Sphere radius'},
        {type:'slider',id:'fill',label:'Inflate ( fraction of touching r )',min:0.2,max:1,step:0.01,value:0.4},
        {type:'button',id:'inflate',label:'▶ Inflate to touch'},
        {type:'readout',id:'pe',label:'Packing efficiency'},
        {type:'readout',id:'void',label:'Empty space'},
        {type:'readout',id:'max',label:'Maximum'},
      ],
      sync(){ updateR(); },
      onControl(id,v){
        if(id==='type'){ st.type=v; build(); }
        if(id==='fill'){ st.fill=v; st.anim=false; updateR(); }
        if(id==='inflate'){ st.anim=true; }
      },
      update(){ if(st.anim){ st.fill=Math.min(1,st.fill+0.012); updateR(); if(st.fill>=1){ st.anim=false; } return {set:{fill:st.fill}}; } }
    };
  }
});

/* 6. Close Packing */
TOPICS.push({
  id:'close', num:6, file:'06-close-packing.html', short:'Close Packing', name:'Close Packing: HCP & CCP', icon:ICON.close,
  blurb:'Stack close-packed layers ABAB (hcp) vs ABCABC (ccp).',
  info:()=>({tag:'Layer Stacking', title:'Close Packing of Spheres',
    html:`<p>Spheres pack most efficiently (74%) in close-packed layers. The difference between the two close-packed structures is <b>how the third layer sits</b>.</p>
    <div class="fact"><span class="k">HCP</span><span><b>ABAB…</b> — the third layer sits directly above the first. Hexagonal close packing (e.g. Mg, Zn).</span></div>
    <div class="fact"><span class="k">CCP / FCC</span><span><b>ABCABC…</b> — the third layer occupies new positions. Cubic close packing (e.g. Cu, Ag, Au).</span></div>
    <p>Both give CN = 12 and 74% efficiency. Use <b>Explode</b> to separate the layers and the toggle to switch stacking sequence.</p>`}),
  build(){
    const group=new THREE.Group(); const stack=new THREE.Group(); group.add(stack);
    const r=0.5, d=2*r; const st={type:'ccp',explode:0.6,layers:4};
    const cols=[0xe5459b, 0x5fb85a, 0xffd166];   // A pink · B green · C amber (distinct layers)
    const shift=new THREE.Vector3(r, 0, r/Math.sqrt(3));
    let layerGroups=[];
    function makeLayer(colorHex){
      const g=new THREE.Group(); const R=3;
      for(let i=-R;i<=R;i++)for(let j=-R;j<=R;j++){
        const x=d*(i + (j&1?0.5:0)); const z=d*j*Math.sqrt(3)/2;
        if(Math.hypot(x,z)>R*d*1.05) continue;
        const a=atom(r,colorHex,{glowOpacity:0.4}); a.position.set(x,0,z); g.add(a);
      }
      return g;
    }
    function build(){
      clearGroup(stack); layerGroups=[];
      const seq=[]; for(let L=0;L<st.layers;L++){ seq.push( st.type==='hcp' ? (L%2) : (L%3) ); }
      seq.forEach((idx,L)=>{
        const g=makeLayer(cols[idx]);
        g.userData.mult = st.type==='hcp' ? (L%2) : (L%3); g.userData.L=L;
        layerGroups.push(g); stack.add(g);
        const lbl=textSprite(['A','B','C'][idx],{color:'#'+cols[idx].toString(16).padStart(6,'0'),scale:0.8});
        g.userData.label=lbl; stack.add(lbl);
      });
      position();
    }
    const vy=d*Math.sqrt(2/3);
    function position(){
      const total=(st.layers-1);
      layerGroups.forEach(g=>{
        const L=g.userData.L, mult=g.userData.mult;
        const y=(L-total/2)*vy*(1+st.explode*1.4);
        g.position.set(shift.x*mult, y, shift.z*mult);
        if(g.userData.label){ g.userData.label.position.set(shift.x*mult-4.2, y, shift.z*mult); }
      });
      setReadout('seq', st.type==='hcp'?'A B A B …':'A B C A B C …');
      setReadout('eff','74 %  ·  CN 12');
    }
    build();
    return { group, camera:{pos:[9,6,10],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Stacking sequence'},
        {type:'seg',id:'type',label:'',options:[['hcp','HCP  (ABAB)'],['ccp','CCP  (ABCABC)']],value:'ccp'},
        {type:'heading',label:'View'},
        {type:'slider',id:'explode',label:'Explode layers',min:0,max:1.4,step:0.01,value:0.6},
        {type:'slider',id:'layers',label:'Number of layers',min:2,max:6,step:1,value:4},
        {type:'readout',id:'seq',label:'Sequence'},
        {type:'readout',id:'eff',label:'Efficiency'},
      ],
      sync(){ position(); },
      onControl(id,v){ if(id==='type'){st.type=v;build();} else if(id==='layers'){st.layers=Math.round(v);build();} else if(id==='explode'){st.explode=v;position();} }
    };
  }
});

/* 7. Voids */
TOPICS.push({
  id:'voids', num:7, file:'07-voids.html', short:'Voids', name:'Tetrahedral & Octahedral Voids', icon:ICON.voids,
  blurb:'Explore the tetrahedral (4) and octahedral (6) holes in close packing.',
  info:()=>({tag:'Interstitial Sites', title:'Voids in Close Packing',
    html:`<p>Even in 74%-efficient close packing, gaps remain. These <b>voids</b> (holes) are where smaller ions sit in ionic crystals.</p>
    <div class="fact"><span class="k">Tetrahedral</span><span>Surrounded by <b>4</b> spheres. There are <b>2N</b> tetrahedral voids for N close-packed atoms. Smaller (radius ratio 0.225).</span></div>
    <div class="fact"><span class="k">Octahedral</span><span>Surrounded by <b>6</b> spheres. There are <b>N</b> octahedral voids. Larger (radius ratio 0.414).</span></div>
    <p>Switch between the two void types — the surrounding spheres turn translucent and the void is shown as a glowing marker at the centre.</p>`}),
  build(){
    const group=new THREE.Group(); const g=new THREE.Group(); group.add(g);
    const st={type:'oct'}; const R=1.0;
    function build(){
      clearGroup(g); let pts=[], label='';
      if(st.type==='tet'){
        const s=1.633*R;
        pts=[ new THREE.Vector3(0,0.6124*s,0), new THREE.Vector3(0,-0.2041*s,0.5774*s),
              new THREE.Vector3(0.5*s,-0.2041*s,-0.2887*s), new THREE.Vector3(-0.5*s,-0.2041*s,-0.2887*s) ];
        label='Tetrahedral void · 4 neighbours';
      } else {
        const s=1.414*R;
        pts=[ new THREE.Vector3(s,0,0),new THREE.Vector3(-s,0,0),new THREE.Vector3(0,s,0),
              new THREE.Vector3(0,-s,0),new THREE.Vector3(0,0,s),new THREE.Vector3(0,0,-s) ];
        label='Octahedral void · 6 neighbours';
      }
      pts.forEach(p=>{ const a=atom(R,COL.A,{opacity:0.42,glow:true,glowOpacity:0.25}); a.position.copy(p); g.add(a); });
      for(let i=0;i<pts.length;i++)for(let j=i+1;j<pts.length;j++){
        if(st.type==='oct' && pts[i].clone().add(pts[j]).length()<0.001) continue;
        g.add(bond(pts[i],pts[j],COL.edge,0.025));
      }
      const v=atom(st.type==='tet'?0.26:0.42, COL.void,{glowOpacity:0.9}); g.add(v);
      const lbl=textSprite(label,{color:'#5ef2a0',scale:0.55,bg:'rgba(10,20,30,.6)'}); lbl.position.set(0,1.9,0); g.add(lbl);
      setReadout('cn', st.type==='tet'?'4':'6');
      setReadout('num', st.type==='tet'?'2 × N atoms':'1 × N atoms');
    }
    build();
    return { group, camera:{pos:[5,4,6],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Void type'},
        {type:'seg',id:'type',label:'',options:[['tet','Tetrahedral'],['oct','Octahedral']],value:'oct'},
        {type:'readout',id:'cn',label:'Coordination'},
        {type:'readout',id:'num',label:'Number of voids'},
      ],
      sync(){ build(); },
      onControl(id,v){ if(id==='type'){st.type=v;build();} }
    };
  }
});

/* 8. Radius Ratio Rule */
TOPICS.push({
  id:'radius', num:8, file:'08-radius-ratio.html', short:'Radius Ratio', name:'Radius Ratio Rule', icon:ICON.radius,
  blurb:'Grow the cation and watch coordination jump: 2 → 3 → 4 → 6 → 8.',
  info:()=>({tag:'Predicting Structure', title:'Radius Ratio Rule',
    html:`<p>The ratio <b>ρ = r<sub>cation</sub> / r<sub>anion</sub></b> decides how many anions can pack around a cation — i.e. the coordination number and geometry.</p>
    <div class="fact"><span class="k">&lt; 0.155</span><span>CN 2 — Linear</span></div>
    <div class="fact"><span class="k">0.155–0.225</span><span>CN 3 — Trigonal planar</span></div>
    <div class="fact"><span class="k">0.225–0.414</span><span>CN 4 — Tetrahedral (e.g. ZnS)</span></div>
    <div class="fact"><span class="k">0.414–0.732</span><span>CN 6 — Octahedral (e.g. NaCl)</span></div>
    <div class="fact"><span class="k">0.732–1.0</span><span>CN 8 — Cubic (e.g. CsCl)</span></div>
    <p>Drag the slider — the cation (orange) grows and the anions rearrange into the geometry predicted by the ratio.</p>`}),
  build(){
    const group=new THREE.Group(); const g=new THREE.Group(); group.add(g);
    const Ranion=1.0; const st={rho:0.5};
    function geometryFor(rho){
      if(rho<0.155) return {cn:2,name:'Linear',pts:[[1,0,0],[-1,0,0]]};
      if(rho<0.225) return {cn:3,name:'Trigonal planar',pts:[[1,0,0],[-0.5,0,0.866],[-0.5,0,-0.866]]};
      if(rho<0.414) return {cn:4,name:'Tetrahedral',pts:[[0,1,0],[0,-0.333,0.943],[0.816,-0.333,-0.471],[-0.816,-0.333,-0.471]]};
      if(rho<0.732) return {cn:6,name:'Octahedral',pts:[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]};
      return {cn:8,name:'Cubic',pts:[[1,1,1],[1,1,-1],[1,-1,1],[1,-1,-1],[-1,1,1],[-1,1,-1],[-1,-1,1],[-1,-1,-1]].map(p=>p.map(c=>c*0.577))};
    }
    let cation, geo;
    function build(){
      clearGroup(g); geo=geometryFor(st.rho);
      const rc=st.rho*Ranion; const dist=Ranion+rc+0.15;
      cation=atom(rc,COL.cation,{glowOpacity:0.8}); g.add(cation);
      geo.pts.forEach(p=>{ const a=atom(Ranion,COL.anion,{opacity:0.85,glowOpacity:0.3});
        const v=new THREE.Vector3(...p).normalize().multiplyScalar(dist); a.position.copy(v); g.add(a);
        g.add(bond(new THREE.Vector3(0,0,0),v,COL.edge,0.02)); });
      const lbl=textSprite(geo.name+' · CN '+geo.cn,{color:'#ffd166',scale:0.6,bg:'rgba(10,20,30,.6)'}); lbl.position.set(0,dist+Ranion+0.4,0); g.add(lbl);
      setReadout('rho', st.rho.toFixed(3)); setReadout('cn', geo.cn+''); setReadout('name', geo.name);
    }
    build();
    return { group, camera:{pos:[5,4,6],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Radius ratio  ρ = r₊ / r₋'},
        {type:'slider',id:'rho',label:'ρ',min:0.05,max:1,step:0.005,value:0.5},
        {type:'readout',id:'rho',label:'Ratio ρ'},
        {type:'readout',id:'cn',label:'Coordination number'},
        {type:'readout',id:'name',label:'Geometry'},
      ],
      sync(){ build(); },
      onControl(id,v){ if(id==='rho'){ const old=geo?geo.cn:0; st.rho=v;
        const ng=geometryFor(v); if(ng.cn!==old){ build(); } else { cation.scale.setScalar(st.rho*Ranion); setReadout('rho',v.toFixed(3)); } } }
    };
  }
});

/* 9. Density of a Unit Cell */
TOPICS.push({
  id:'density', num:9, file:'09-density.html', short:'Density Calculation', name:'Density of a Unit Cell', icon:ICON.density,
  blurb:'Live calculator: d = Z·M / (a³·Nₐ). Try NaCl, KCl, metals…',
  info:()=>({tag:'Calculation', title:'Density of a Unit Cell',
    html:`<p>From the unit cell we can calculate the density of a crystal — a favourite exam derivation.</p>
    <div class="formula">d = ( Z × M ) / ( a³ × N<sub>A</sub> )</div>
    <ul>
      <li><b>Z</b> = atoms per unit cell (SC 1, BCC 2, FCC 4)</li>
      <li><b>M</b> = molar mass (g mol⁻¹)</li>
      <li><b>a</b> = edge length (cm)</li>
      <li><b>N<sub>A</sub></b> = 6.022 × 10²³</li>
    </ul>
    <p>Enter the values — the density updates live, with the working shown step by step.</p>`}),
  build(){
    const group=new THREE.Group(); const cellG=new THREE.Group(); group.add(cellG);
    const S=3.4; const st={type:'fcc', M:58.5, a:5.64, asize:0.42};
    const Zmap={sc:1,bcc:2,fcc:4};
    function touchR(){ return st.type==='sc'? S/2 : st.type==='bcc'? Math.sqrt(3)*S/4 : Math.sqrt(2)*S/4; }
    function buildCell(){
      clearGroup(cellG); cellG.add(boxEdges(S,S,S,COL.edge,0.9));
      const h=S/2; const r=st.asize*touchR();
      for(const x of[-h,h])for(const y of[-h,h])for(const z of[-h,h]){ const a=atom(r,COL.green,{glowOpacity:0.45}); a.position.set(x,y,z); cellG.add(a); }
      if(st.type==='bcc'){ const a=atom(r,COL.pink,{glowOpacity:0.6}); cellG.add(a); }
      if(st.type==='fcc'){ [[0,0,h],[0,0,-h],[0,h,0],[0,-h,0],[h,0,0],[-h,0,0]].forEach(c=>{ const a=atom(r,COL.pink,{glowOpacity:0.55}); a.position.set(...c); cellG.add(a);}); }
    }
    function calc(){
      const Z=Zmap[st.type]; const NA=6.022e23; const aCm=st.a*1e-8; const vol=Math.pow(aCm,3);
      const d=(Z*st.M)/(vol*NA);
      setReadout('z', Z+''); setReadout('vol', vol.toExponential(3)+' cm³');
      setReadout('dens', d.toFixed(3)+' g cm⁻³');
      setReadout('work', `(${Z} × ${st.M}) / (${st.a}×10⁻⁸)³ × 6.022×10²³`);
    }
    buildCell();
    return { group, camera:{pos:[6,5,8],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Unit cell'},
        {type:'seg',id:'type',label:'',options:[['sc','SC (Z=1)'],['bcc','BCC (Z=2)'],['fcc','FCC (Z=4)']],value:'fcc'},
        {type:'heading',label:'Inputs'},
        {type:'number',id:'M',label:'Molar mass M (g/mol)',value:58.5,step:0.1},
        {type:'number',id:'a',label:'Edge length a (×10⁻⁸ cm = Å)',value:5.64,step:0.01},
        {type:'slider',id:'asize',label:'Atom size ( × touching )',min:0.25,max:1,step:0.01,value:0.42},
        {type:'readout',id:'z',label:'Z (atoms/cell)'},
        {type:'readout',id:'vol',label:'Cell volume a³'},
        {type:'readout',id:'dens',label:'Density d'},
        {type:'heading',label:'Working'},
        {type:'readout',id:'work',label:'d ='},
      ],
      sync(){ calc(); },
      onControl(id,v){ if(id==='type'){st.type=v;buildCell();} else if(id==='M'){st.M=parseFloat(v)||0;} else if(id==='a'){st.a=parseFloat(v)||0.0001;} else if(id==='asize'){st.asize=v;buildCell();return;} calc(); }
    };
  }
});

/* 10. Crystal Defects */
TOPICS.push({
  id:'defects', num:10, file:'10-crystal-defects.html', short:'Crystal Defects', name:'Imperfections in Solids', icon:ICON.defects,
  blurb:'Schottky, Frenkel, metal excess, metal deficiency & impurity defects.',
  info:()=>({tag:'Point Defects', title:'Imperfections in Solids',
    html:`<p>Real crystals have <b>defects</b>. In this model ionic lattice, <b style="color:#e5459b">cations are pink</b> and <b style="color:#5fb85a">anions are green</b> — just like the textbook.</p>
    <p><b>Stoichiometric</b> defects:</p>
    <div class="fact"><span class="k">Schottky</span><span>Equal cation + anion vacancies. Density decreases (NaCl, KCl).</span></div>
    <div class="fact"><span class="k">Frenkel</span><span>A small ion shifts to an interstitial site. Density unchanged (AgBr, ZnS).</span></div>
    <p><b>Non-stoichiometric</b> defects:</p>
    <div class="fact"><span class="k">Metal excess</span><span>An anion vacancy traps an electron — an <b>F-centre</b> (gives colour). e.g. Na₁₊ₓCl.</span></div>
    <div class="fact"><span class="k">Metal deficiency</span><span>A cation is missing; two others are oxidised to <b style="color:#f0891f">Fe³⁺ (orange)</b>. e.g. FeₓO.</span></div>
    <div class="fact"><span class="k">Impurity</span><span>A foreign cation replaces a host ion, creating a cation vacancy (CdCl₂ in AgCl).</span></div>`}),
  build(){
    const group=new THREE.Group(); const g=new THREE.Group(); group.add(g);
    const N=3, sp=1.7; const st={type:'perfect', grow:1};
    const key=(i,j,k)=>`${i},${j},${k}`;
    function vac(pos,isCat){
      const b=boxEdges(0.55,0.55,0.55, isCat?COL.cation:COL.anion, 0.95); b.position.copy(pos); g.add(b);
      const l=textSprite('vacancy',{color:isCat?'#e5459b':'#5fb85a',scale:0.3}); l.position.copy(pos).add(new THREE.Vector3(0,0.55,0)); g.add(l);
    }
    function build(){
      clearGroup(g); const off=(N-1)/2*sp;
      const catVac=new Set(), anVac=new Set(), oxid=new Set(); let displaced=null, fcentre=null, impCell=null;
      if(st.type==='schottky'){ catVac.add(key(1,1,0)); anVac.add(key(2,1,0)); }
      if(st.type==='frenkel'){ displaced=key(2,0,0); }
      if(st.type==='metalexcess'){ fcentre=key(2,1,0); }
      if(st.type==='metaldef'){ catVac.add(key(1,1,0)); oxid.add(key(0,0,0)); oxid.add(key(2,2,0)); }
      if(st.type==='impurity'){ impCell=key(1,1,0); catVac.add(key(0,2,0)); }
      for(let i=0;i<N;i++)for(let j=0;j<N;j++)for(let k=0;k<N;k++){
        const kk=key(i,j,k); const isCat=(i+j+k)%2===0;
        const pos=new THREE.Vector3(i*sp-off,j*sp-off,k*sp-off);
        if(catVac.has(kk)){ vac(pos,true); continue; }
        if(anVac.has(kk)){ vac(pos,false); continue; }
        if(displaced===kk){
          vac(pos,true);
          const a=atom(0.3,COL.cation,{glowOpacity:0.9}); a.position.copy(pos).add(new THREE.Vector3(sp*0.5,sp*0.5,0)); g.add(a);
          g.add(dashedLine(pos.clone(),a.position.clone(),COL.cation));
          const l=textSprite('interstitial',{color:'#e5459b',scale:0.32,bg:'rgba(10,20,30,.6)'}); l.position.copy(a.position).add(new THREE.Vector3(0,0.5,0)); g.add(l);
          continue;
        }
        if(fcentre===kk){
          const b=boxEdges(0.55,0.55,0.55,COL.anion,0.9); b.position.copy(pos); g.add(b);
          const e=atom(0.2,0x9fd8ff,{glowOpacity:1}); e.position.copy(pos); g.add(e);
          const l=textSprite('F-centre (e⁻)',{color:'#9fd8ff',scale:0.34,bg:'rgba(10,20,30,.6)'}); l.position.copy(pos).add(new THREE.Vector3(0,0.6,0)); g.add(l);
          continue;
        }
        let col=isCat?COL.cation:COL.anion, rad=isCat?0.42:0.55, glowO=0.4;
        if(oxid.has(kk)){ col=COL.fe3; glowO=0.9; }
        if(impCell===kk){ col=COL.fe3; rad=0.5; glowO=0.9;
          const l=textSprite('impurity',{color:'#f0891f',scale:0.34,bg:'rgba(10,20,30,.6)'}); l.position.copy(pos).add(new THREE.Vector3(0,0.6,0)); g.add(l); }
        const a=atom(rad*st.grow, col, {glowOpacity:glowO}); a.position.copy(pos); g.add(a);
      }
      if(oxid.size){ const first=[...oxid][0].split(',').map(Number);
        const p=new THREE.Vector3(first[0]*sp-off,first[1]*sp-off,first[2]*sp-off);
        const l=textSprite('Fe³⁺',{color:'#f0891f',scale:0.34,bg:'rgba(10,20,30,.6)'}); l.position.copy(p).add(new THREE.Vector3(0,0.6,0)); g.add(l); }
      const desc={perfect:'Perfect crystal — no defects',schottky:'Schottky — cation + anion vacancy pair',frenkel:'Frenkel — cation shifted to interstitial',metalexcess:'Metal excess — anion vacancy + trapped e⁻ (F-centre)',metaldef:'Metal deficiency — cation vacancy + Fe²⁺→Fe³⁺',impurity:'Impurity — foreign cation + cation vacancy'};
      const effect={perfect:'—',schottky:'Density decreases',frenkel:'Density unchanged',metalexcess:'Gives colour · n-type (Na₁₊ₓCl)',metaldef:'p-type · FeₓO (x = 0.93–0.98)',impurity:'Creates a cation vacancy'};
      setReadout('desc',desc[st.type]); setReadout('effect',effect[st.type]);
    }
    build();
    return { group, camera:{pos:[6,5,8],target:[0,0,0]},
      controls:[
        {type:'heading',label:'Defect type'},
        {type:'seg',id:'type',label:'',options:[['perfect','Perfect'],['schottky','Schottky'],['frenkel','Frenkel'],['metalexcess','Metal excess'],['metaldef','Metal deficiency'],['impurity','Impurity']],value:'perfect'},
        {type:'heading',label:'Ion size'},
        {type:'slider',id:'grow',label:'Grow ions to touch',min:1,max:1.75,step:0.01,value:1},
        {type:'readout',id:'desc',label:'Defect'},
        {type:'readout',id:'effect',label:'Effect'},
      ],
      sync(){ build(); },
      onControl(id,v){ if(id==='type'){st.type=v;build();} else if(id==='grow'){st.grow=v;build();} }
    };
  }
});

/* ============================ RENDER ENGINE ============================ */
function makeLab(canvas, opts={}){
  const renderer=new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.localClippingEnabled=true;   // enables the "cut section" space-filling view
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(45,1,0.1,1000); camera.position.set(6,5,9);
  const orbit=new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping=true; orbit.dampingFactor=0.07; orbit.minDistance=2; orbit.maxDistance=80;
  orbit.autoRotate=opts.autoRotate!==false; orbit.autoRotateSpeed=0.9;
  orbit.enablePan=true; orbit.screenSpacePanning=true;   // free pan (right-drag / two-finger)
  orbit.zoomSpeed=1.1; orbit.rotateSpeed=0.9;

  scene.add(new THREE.AmbientLight(0x6677aa, 1.1));
  scene.add(new THREE.HemisphereLight(0xbfe3ff, 0x281c44, 0.9));
  const key=new THREE.DirectionalLight(0xffffff,1.4); key.position.set(8,12,8); scene.add(key);
  const p1=new THREE.PointLight(0x38e1ff,60,60); p1.position.set(-9,6,7); scene.add(p1);
  const p2=new THREE.PointLight(0xff5fa2,50,60); p2.position.set(9,-5,-6); scene.add(p2);
  const p3=new THREE.PointLight(0x8b5cf6,40,60); p3.position.set(0,9,-8); scene.add(p3);

  // starfield
  let stars=null;
  if(opts.stars!==false){
    const Nn=600, pos=new Float32Array(Nn*3);
    for(let i=0;i<Nn;i++){ const r=30+Math.random()*40, t=Math.random()*Math.PI*2, ph=Math.acos(2*Math.random()-1);
      pos[i*3]=r*Math.sin(ph)*Math.cos(t); pos[i*3+1]=r*Math.sin(ph)*Math.sin(t); pos[i*3+2]=r*Math.cos(ph); }
    const gg=new THREE.BufferGeometry(); gg.setAttribute('position',new THREE.BufferAttribute(pos,3));
    stars=new THREE.Points(gg,new THREE.PointsMaterial({color:0x9fc4ff,size:0.13,transparent:true,opacity:0.5,blending:THREE.AdditiveBlending,depthWrite:false}));
    scene.add(stars);
  }

  const lab={renderer,scene,camera,orbit,current:null,playing:true,
    transitioning:false, userControlled:false,
    camGoal:new THREE.Vector3(6,5,9), tgtGoal:new THREE.Vector3()};

  function applyCam(c){
    if(c){ lab.camGoal.set(...c.pos); lab.tgtGoal.set(...c.target); }
    else { lab.camGoal.set(6,5,9); lab.tgtGoal.set(0,0,0); }
    const aspectFactor=Math.max(1, 1.45/camera.aspect);
    const dir=lab.camGoal.clone().sub(lab.tgtGoal).multiplyScalar(1.65*aspectFactor);
    lab.camGoal.copy(lab.tgtGoal).add(dir);
    lab.transitioning=true;          // glide to the new framing, then hand control to the user
  }
  lab.applyCam=applyCam;

  // the moment the user grabs the model, stop any auto-glide so rotate/pan/zoom is unrestricted
  orbit.addEventListener('start',()=>{ lab.transitioning=false; lab.userControlled=true; });

  lab.loadTopic=function(topic){
    if(lab.current){ scene.remove(lab.current.group); disposeGroup(lab.current.group); lab.current=null; }
    const m=topic.build(); lab.current=m; lab.current.topic=topic; scene.add(m.group);
    applyCam(m.camera); if(m.sync) m.sync();
    return m;
  };

  function resize(){
    let w,h;
    if(opts.fullscreen){ w=innerWidth; h=innerHeight; }      // stable: no clientWidth feedback loop
    else { w=canvas.clientWidth||canvas.parentElement.clientWidth||innerWidth;
           h=canvas.clientHeight||canvas.parentElement.clientHeight||innerHeight; }
    if(w<1||h<1) return;
    renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix();
    // only auto-refit while the user hasn't taken manual control (so resizing never fights them)
    if(lab.current && !lab.userControlled) applyCam(lab.current.camera);
  }
  lab.resize=resize;
  // only observe the canvas for sized (non-fullscreen) labs; fullscreen tracks window resize
  if(!opts.fullscreen && 'ResizeObserver' in window){ new ResizeObserver(resize).observe(canvas); }
  addEventListener('resize',resize); requestAnimationFrame(resize);

  const clock=new THREE.Clock();
  function animate(){
    requestAnimationFrame(animate);
    const dt=Math.min(clock.getDelta(),0.05), t=clock.elapsedTime;
    // glide to the framing only during a transition; once arrived (or the user interacts) leave the camera alone
    if(lab.transitioning){
      camera.position.lerp(lab.camGoal,0.08); orbit.target.lerp(lab.tgtGoal,0.08);
      if(camera.position.distanceTo(lab.camGoal)<0.05 && orbit.target.distanceTo(lab.tgtGoal)<0.02) lab.transitioning=false;
    }
    if(stars) stars.rotation.y+=dt*0.01;
    if(lab.current && lab.current.update && lab.playing){ const ret=lab.current.update(t,dt); if(lab.onReturn) lab.onReturn(ret); }
    orbit.update(); renderer.render(scene,camera);
  }
  animate();
  return lab;
}

/* ============================ DOCK / CONTROL DOM ============================ */
function buildControlGroup(d, lab, applyReturn){
  const row=document.createElement('div'); row.className='cg cg-'+d.type;
  if(d.type==='heading'){ row.className='cg cg-heading'; row.textContent=d.label; }
  else if(d.type==='slider'){
    row.innerHTML=`<label class="lab"><span>${d.label}</span><span class="val">${(+d.value).toFixed(d.step<1?2:0)}</span></label>`;
    const inp=document.createElement('input'); inp.type='range'; inp.min=d.min; inp.max=d.max; inp.step=d.step; inp.value=d.value;
    const val=row.querySelector('.val');
    inp.oninput=()=>{ val.textContent=(+inp.value).toFixed(d.step<1?2:0); applyReturn(lab.current.onControl(d.id, parseFloat(inp.value))); };
    row.appendChild(inp); row._input=inp; row._val=val; row.dataset.cid=d.id;
  }
  else if(d.type==='seg'){
    if(d.label){ const l=document.createElement('label'); l.className='lab'; l.innerHTML=`<span>${d.label}</span>`; row.appendChild(l); }
    const seg=document.createElement('div'); seg.className='seg';
    d.options.forEach(([val,lab2])=>{ const b=document.createElement('button'); b.textContent=lab2; b.dataset.v=val;
      if(val===d.value) b.classList.add('on');
      b.onclick=()=>{ seg.querySelectorAll('button').forEach(x=>x.classList.remove('on')); b.classList.add('on');
        applyReturn(lab.current.onControl(d.id,val)); };
      seg.appendChild(b); });
    row.appendChild(seg); row.dataset.cid=d.id;
  }
  else if(d.type==='toggle'){
    row.innerHTML=`<div class="toggle${d.value?' on':''}"><span>${d.label}</span><span class="sw"></span></div>`;
    const tg=row.querySelector('.toggle'); let state=!!d.value;
    tg.onclick=()=>{ state=!state; tg.classList.toggle('on',state); applyReturn(lab.current.onControl(d.id,state)); };
  }
  else if(d.type==='button'){
    const b=document.createElement('button'); b.className='bigbtn'; b.textContent=d.label;
    b.onclick=()=>applyReturn(lab.current.onControl(d.id,true)); row.appendChild(b);
  }
  else if(d.type==='number'){
    row.className='cg field';
    row.innerHTML=`<label>${d.label}</label>`;
    const inp=document.createElement('input'); inp.type='number'; inp.value=d.value; if(d.step)inp.step=d.step;
    inp.oninput=()=>applyReturn(lab.current.onControl(d.id, inp.value)); row.appendChild(inp);
  }
  else if(d.type==='readout'){
    row.className='cg readout';
    row.innerHTML=`<span class="rk">${d.label}</span><span class="rv" data-readout="${d.id}">—</span>`;
  }
  return row;
}

function renderControls(container, defs, lab){
  container.innerHTML='';
  function applyReturn(ret){
    if(!ret||!ret.set) return;
    Object.entries(ret.set).forEach(([cid,value])=>{
      const row=[...container.querySelectorAll('[data-cid]')].find(r=>r.dataset.cid===cid);
      if(!row) return;
      if(row._input){ row._input.value=value; if(row._val) row._val.textContent=(+value).toFixed(row._input.step<1?2:0); }
      else if(row.querySelector('.seg')){ row.querySelectorAll('.seg button').forEach(b=>b.classList.toggle('on', b.dataset.v==value)); }
    });
  }
  lab.onReturn=applyReturn;
  defs.forEach(d=>container.appendChild(buildControlGroup(d, lab, applyReturn)));
}

/* ============================ PUBLIC: single chapter page ============================ */
export function startChapter(id){
  const topic=TOPICS.find(t=>t.id===id);
  if(!topic){ console.error('Unknown topic',id); return; }
  const idx=TOPICS.indexOf(topic);
  document.title=`${topic.name} · The Solid State`;

  const canvas=document.getElementById('scene');
  const lab=makeLab(canvas,{autoRotate:true, fullscreen:true});
  const m=lab.loadTopic(topic);

  // header text
  const $=s=>document.querySelector(s);
  if($('#topicTitle')) $('#topicTitle').textContent=topic.name;
  if($('#topicNum')) $('#topicNum').textContent=String(topic.num).padStart(2,'0')+' / '+String(TOPICS.length).padStart(2,'0');

  // prev / next
  const prev=TOPICS[(idx-1+TOPICS.length)%TOPICS.length], next=TOPICS[(idx+1)%TOPICS.length];
  const prevA=$('#prevLink'), nextA=$('#nextLink');
  if(prevA){ prevA.href='./'+prev.file; prevA.title='Previous: '+prev.name; }
  if(nextA){ nextA.href='./'+next.file; nextA.title='Next: '+next.name; }

  // controls dock — render first, THEN sync so readout elements exist
  const dockBody=$('#dockBody');
  if(dockBody) renderControls(dockBody, m.controls||[], lab);
  if(m.sync) m.sync();

  // info drawer content
  const info=topic.info();
  const infoBody=$('#infoBody');
  if(infoBody) infoBody.innerHTML=`<span class="tag">${info.tag}</span><h2>${info.title}</h2>${info.html}`;

  // buttons
  const learnBtn=$('#learnBtn'), drawer=$('#infoDrawer'), scrim=$('#scrim'), closeBtn=$('#closeInfo');
  function openInfo(){ drawer&&drawer.classList.add('open'); scrim&&scrim.classList.add('on'); }
  function closeInfo(){ drawer&&drawer.classList.remove('open'); scrim&&scrim.classList.remove('on'); }
  learnBtn&&(learnBtn.onclick=openInfo); closeBtn&&(closeBtn.onclick=closeInfo); scrim&&(scrim.onclick=closeInfo);

  const dock=$('#dock'), dockToggle=$('#dockToggle');
  dockToggle&&(dockToggle.onclick=()=>dock.classList.toggle('collapsed'));

  const spinBtn=$('#spinBtn'), playBtn=$('#playBtn'), resetBtn=$('#resetBtn');
  spinBtn&&(spinBtn.onclick=()=>{ lab.orbit.autoRotate=!lab.orbit.autoRotate; spinBtn.classList.toggle('active',lab.orbit.autoRotate); });
  playBtn&&(playBtn.onclick=()=>{ lab.playing=!lab.playing; playBtn.classList.toggle('active',lab.playing); });
  resetBtn&&(resetBtn.onclick=()=>{ lab.userControlled=false; lab.applyCam(lab.current.camera); });

  // keyboard: i = info, arrows = prev/next
  addEventListener('keydown',e=>{
    if(e.key==='i'||e.key==='I'){ drawer.classList.contains('open')?closeInfo():openInfo(); }
    if(e.key==='ArrowRight'&&nextA) location.href=nextA.href;
    if(e.key==='ArrowLeft'&&prevA) location.href=prevA.href;
    if(e.key==='Escape') closeInfo();
  });

  // collapse dock by default on small screens
  if(innerWidth<=720 && dock) dock.classList.add('collapsed');
  return lab;
}

/* ============================ PUBLIC: landing showcase ============================ */
export function startShowcase(){
  const canvas=document.getElementById('showcase');
  if(!canvas) return;
  const lab=makeLab(canvas,{autoRotate:true, stars:true});
  const presets={
    cubic:{topic:'cubic', after:m=>{ m.onControl('type','fcc'); }},
    close:{topic:'close', after:null},
    voids:{topic:'voids', after:null},
    radius:{topic:'radius', after:null},
  };
  function show(key){
    const p=presets[key]; const topic=TOPICS.find(t=>t.id===p.topic);
    const m=lab.loadTopic(topic); if(p.after) p.after(m);
    document.querySelectorAll('[data-model]').forEach(b=>b.classList.toggle('on', b.dataset.model===key));
    const cap=document.getElementById('showcaseCaption');
    if(cap) cap.textContent=topic.name;
  }
  document.querySelectorAll('[data-model]').forEach(b=>{ b.onclick=()=>show(b.dataset.model); });
  show('cubic');
  return lab;
}
