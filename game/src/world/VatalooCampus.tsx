import {useEffect,useMemo} from "react";
import type {ReactNode} from "react";
import * as THREE from "three";
import {B,Sign} from "./props";
import {houseMaterial} from "../houses/materials";
import {concreteMaps} from "../render/textures";
import {buildCampusFacades,darkFacade,facadeStyle,type FacadeMat} from "./campusFacades";
import {Decal} from "../render/decal";
import {mat} from "../render/materials";
import {Walkway} from "./Walkways";
import type {Point} from "./v6";
import {CAMPUS_BUILDINGS,CAMPUS_ROADS,CAMPUS_WALKWAYS,COLUMBIA_Z,CREEK_WIDTH,LAUREL_CREEK,PONDS,RING_DIMS,RING_POINTS,SKYBRIDGE,SKYBRIDGES,toWing,type CampusBuilding,type CampusWing} from "./campus";
import {ribbonJunctions} from "./streetRibbon";
import {RibbonStreet} from "./StreetDetails";
import {CampusPlazas} from "./CampusPlazas";

/** Office glazing: reflective glass over rooms you can half see into (lit, dim, dark, or blinds down; one variant per pane). */
let officeTex: THREE.CanvasTexture | null = null;
function officeTexture() {
 if (officeTex) return officeTex;
 const W = 128, H = 128, c = document.createElement("canvas");
 c.width = W * 4; c.height = H;
 const x = c.getContext("2d")!;
 for (let v = 0; v < 4; v++) {
  const o = v * W;
  // Back wall and ceiling, darker toward the floor.
  const g = x.createLinearGradient(0, 0, 0, H);
  const lit = v === 0 ? 1 : v === 1 ? 0.55 : v === 2 ? 0.18 : 0.8;
  g.addColorStop(0, `rgba(${Math.round(150 * lit)},${Math.round(146 * lit)},${Math.round(132 * lit)},1)`);
  g.addColorStop(0.3, `rgba(${Math.round(92 * lit)},${Math.round(90 * lit)},${Math.round(84 * lit)},1)`);
  g.addColorStop(1, `rgba(${Math.round(26 * lit)},${Math.round(26 * lit)},${Math.round(25 * lit)},1)`);
  x.fillStyle = g; x.fillRect(o, 0, W, H);
  if (v < 2) {
   // Ceiling light panels in perspective, desks and partitions, a figure or two.
   x.fillStyle = v === 0 ? "#fffbe9" : "#c9c4b0";
   for (const lx of [14, 54, 94]) x.fillRect(o + lx, 8, 22, 5);
   x.fillStyle = "rgba(20,22,24,0.85)";
   for (const dx of [6, 46, 86]) { x.fillRect(o + dx, 78, 34, 5); x.fillRect(o + dx + 2, 83, 3, 20); x.fillRect(o + dx + 29, 83, 3, 20); }
   x.fillStyle = "rgba(60,70,78,0.9)";
   x.fillRect(o + 30, 64, 2, 40); x.fillRect(o + 70, 64, 2, 40);
   x.fillStyle = "rgba(170,190,205,0.9)"; x.fillRect(o + 14, 70, 12, 8); x.fillRect(o + 98, 70, 12, 8);
  }
  if (v === 3 || v === 1) {
   // Blinds: muted slats (they catch little light from inside), all the way down or a third of the way.
   const to = v === 3 ? H : H * 0.36;
   for (let y = 0; y < to; y += 5) { x.fillStyle = v === 3 ? "rgba(112,108,98,0.95)" : "rgba(150,145,132,0.92)"; x.fillRect(o, y, W, 4); x.fillStyle = "rgba(60,58,52,0.9)"; x.fillRect(o, y + 4, W, 1); }
  }
 }
 officeTex = new THREE.CanvasTexture(c);
 officeTex.colorSpace = THREE.SRGBColorSpace;
 officeTex.anisotropy = 8;
 return officeTex;
}
let officeMat: THREE.MeshPhysicalMaterial | null = null;
function officeGlass() {
 officeMat ??= new THREE.MeshPhysicalMaterial({ color: "#26343d", emissive: "#ffffff", emissiveMap: officeTexture(), emissiveIntensity: 0.55, metalness: 0.15, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 4.2 });
 return officeMat;
}
/** Smooth precast concrete panels (3 m) with fine joints, tinted per building by vertex colour. */
let precastMat: THREE.MeshStandardMaterial | null = null;
function precast() {
 if (precastMat) return precastMat;
 const p = concreteMaps(), tile = (t: THREE.Texture) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(1 / 3, 1 / 3); c.needsUpdate = true; return c; };
 precastMat = new THREE.MeshStandardMaterial({ map: tile(p.map), normalMap: tile(p.normalMap), roughnessMap: tile(p.roughnessMap), vertexColors: true, color: "#ffffff", roughness: 0.9, normalScale: new THREE.Vector2(0.45, 0.45) });
 // The map averages about 0.4 (linear): scale so the vertex tint comes out as painted.
 precastMat.color.setScalar(2.3);
 return precastMat;
}
const facadeMaterial = (k: FacadeMat) => (k === "office" ? officeGlass() : k === "precast" ? precast() : houseMaterial(k));

/** Every building's walls, windows, roofs and roof plant, merged per material (campusFacades.ts). */
function Facades() {
 const geo = useMemo(() => [...buildCampusFacades(CAMPUS_BUILDINGS)], []);
 useEffect(() => () => geo.forEach(([, g]) => g.dispose()), [geo]);
 return <group name="Campus facades">{geo.map(([k, g]) => <mesh key={k} geometry={g} material={facadeMaterial(k)} castShadow={k !== "office"} receiveShadow />)}</group>;
}

/** Which face of a wing a point outside it is on, and where along that face (local coordinates). */
function faceOf(w:CampusWing,p:Point){
 const [lx,lz]=toWing(p[0],p[1],w),ex=Math.abs(lx)-w.w/2,ez=Math.abs(lz)-w.d/2;
 return ez>=ex?{face:(lz>0?"+z":"-z") as "+z"|"-z",along:lx,out:[0,Math.sign(lz)] as Point,at:[lx,Math.sign(lz)*w.d/2] as Point}:{face:(lx>0?"+x":"-x") as "+x"|"-x",along:lz,out:[Math.sign(lx),0] as Point,at:[Math.sign(lx)*w.w/2,lz] as Point};
}

/** The main entrance of a building (its walls come from Facades). */
function Door({b}:{b:CampusBuilding}){
 const w=b.wings[0],door=faceOf(w,b.door),glass=facadeStyle(b.id).win==="curtain",len=door.face.endsWith("z")?w.w:w.d;
 return <group position={[w.c[0],0,w.c[1]]} rotation={[0,-w.rot,0]}>
  <Entrance b={b} glass={glass} dark={darkFacade(b.id)} at={door.at} out={door.out} width={Math.min(12,len*.4)} sign={len*.85}/>
 </group>;
}

/** Canopy, glass doors and the building's name over them, facing out of the wall at `at`. */
function Entrance({b,glass,dark,at,out,width,sign}:{b:CampusBuilding;glass:boolean;dark:boolean;at:Point;out:Point;width:number;sign:number}){
 return <group position={[at[0],0,at[1]]} rotation={[0,Math.atan2(out[0],out[1]),0]}>
  <B size={[width,.3,5.5]} position={[0,4.7,2.2]} color={glass?"#8a9ea2":"#b7b5a5"}/>
  <B size={[width+.1,.12,5.6]} position={[0,4.9,2.2]} color="#6f7477"/>
  {[-1,1].map(s=><B key={s} size={[.28,4.6,.28]} position={[s*width*.45,2.3,4.6]} color="#5d6366"/>)}
  <B size={[4.4,3.6,.16]} position={[0,1.8,.12]} color="#3a4a52"/>
  <mesh position={[0,1.7,.22]} material={officeGlass()}><boxGeometry args={[4,3.2,.04]}/></mesh>
  <B size={[.08,3.2,.08]} position={[0,1.7,.26]} color="#9aa2a6"/>
  <B size={[5.6,.18,1.6]} position={[0,.09,.8]} color="#bdb8ae" cast={false}/>
  <Decal text={b.name} color={dark?"#f2e7c4":"#344c52"} position={[0,5.95,.35]} rotation={[0,0,0]} size={[Math.min(sign,b.name.length*.75),1.1]}/>
  <Decal text={b.code} color={dark?"#f2e7c4":"#344c52"} position={[width*.45+1.3,2.6,.35]} rotation={[0,0,0]} size={[1.6,1.1]}/>
 </group>;
}

/** A flat shape on the ground (the plaza, the ponds). */
function Flat({poly,color,y,rough=.85,metal=0}:{poly:Point[];color:string;y:number;rough?:number;metal?:number}){
 const g=useMemo(()=>{const s=new THREE.Shape(poly.map(([x,z])=>new THREE.Vector2(x,-z)));const geo=new THREE.ShapeGeometry(s);geo.rotateX(-Math.PI/2);geo.translate(0,y,0);return geo;},[poly,y]);
 useEffect(()=>()=>g.dispose(),[g]);
 return <mesh geometry={g} material={mat(color,{rough,metal})} receiveShadow/>;
}

/** Laurel Creek and its ponds: water ribbons with muddy banks. */
function Creek(){
 return <group name="Laurel Creek">
  <Walkway points={LAUREL_CREEK} width={CREEK_WIDTH+3.4} look="bank" lift={.04}/>
  <Walkway points={LAUREL_CREEK} width={CREEK_WIDTH} look="water" lift={.07}/>
  {PONDS.map((p,i)=><group key={i}><Flat poly={p.map(([x,z])=>{const c=p.reduce((a,q)=>[a[0]+q[0]/p.length,a[1]+q[1]/p.length],[0,0]);return [c[0]+(x-c[0])*1.08,c[1]+(z-c[1])*1.08] as Point;})} color="#6f7f5a" y={.045}/><Flat poly={p} color="#4f8fa1" y={.075} rough={.15} metal={.1}/></group>)}
 </group>;
}

/**
 * Ring Road as one continuous loop (streetRibbon.ts): mitred asphalt, curbs and
 * sidewalks on both sides, and a dashed centre line. The outer curb and
 * sidewalk open where the side streets join, and an apron of asphalt fills
 * the space between each side street's end and the ring.
 */
const RING_STREETS = ribbonJunctions(RING_POINTS, true, RING_DIMS, CAMPUS_ROADS.filter((r) => !r.id.startsWith("vataloo-ring")));
function RingRoad(){
 return <RibbonStreet name="Ring Road" points={RING_POINTS} closed dims={RING_DIMS} junctions={RING_STREETS}/>;
}

/** A glazed skybridge between two buildings, second floor up. */
function Skybridge({s}:{s:(typeof SKYBRIDGES)[number]}){
 const {width:W,height:H,y}=SKYBRIDGE;
 return <group position={[s.mid[0],y,s.mid[1]]} rotation={[0,-s.heading,0]} name={"Skybridge "+s.a+"-"+s.b}>
  <B size={[s.length,H,W]} position={[0,H/2,0]} color="#5a7880"/>
  <B size={[s.length,.4,W+.8]} position={[0,H+.2,0]} color="#c1c9c3"/>
  <B size={[s.length,.5,W+.4]} position={[0,-.25,0]} color="#9aa29c"/>
  {[-1,1].map(k=><B key={k} size={[s.length-.4,1.7,.12]} position={[0,H/2,k*(W/2+.03)]} color="#496673"/>)}
 </group>;
}

export function VatalooCampus({children}:{children?:ReactNode}){
 const benches=useMemo(()=>CAMPUS_WALKWAYS.filter(w=>w.width>3).flatMap(w=>w.points.slice(1).map((q,i)=>{const p=w.points[i],L=Math.hypot(q[0]-p[0],q[1]-p[1]);if(L<30)return null;const dx=(q[0]-p[0])/L,dz=(q[1]-p[1])/L;return {x:(p[0]+q[0])/2-dz*3.4,z:(p[1]+q[1])/2+dx*3.4,h:Math.atan2(dz,dx)};}).filter(b=>b!==null)),[]);
 return <group name="University of Vataloo">
  <RingRoad/>
  {CAMPUS_WALKWAYS.map(w=><Walkway key={w.id} points={w.points} width={w.width}/>)}
  <CampusPlazas/>
  <Creek/>
  <Facades/>
  {CAMPUS_BUILDINGS.map(b=><Door key={b.id} b={b}/>)}
  {SKYBRIDGES.map(s=><Skybridge key={s.a+s.b} s={s}/>)}
  {benches.map((b,i)=><group key={i} position={[b.x,0,b.z]} rotation={[0,-b.h,0]}><B size={[3.2,.12,.9]} position={[0,.55,0]} color="#92795a"/><B size={[3.2,.6,.12]} position={[0,.9,-.42]} color="#92795a"/>{[-1.3,1.3].map(a=><B key={a} size={[.12,.55,.8]} position={[a,.28,0]} color="#4a4f53"/>)}</group>)}
  <Sign text="UNIVERSITY OF VATALOO" sub="Columbia Street · Ring Road · campus map" at={[601,COLUMBIA_Z+12]} heading={-Math.PI/2} width={13}/>
  <Sign text="RING ROAD" sub="Hawthorn Boulevard · campus north" at={[676,COLUMBIA_Z+11]} heading={-Math.PI/2} width={8}/>
  <Sign text="UNIVERSITY AVENUE" sub="Engineering 5 · 6 · 7 · East Campus" at={[892,COLUMBIA_Z+22]} heading={Math.PI} width={10}/>
  <Sign text="LAUREL CREEK" sub="University Station · ponds" at={[564,774]} heading={0} width={7}/>
  {children}
 </group>;
}
