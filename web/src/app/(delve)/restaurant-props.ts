// Restaurant fittings in metres. The Pen batches parts by finish and supplies the scene transform.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type PropMat = "steel" | "steelDark" | "black" | "pale" | "wood" | "trim" | "green" | "amber" | "clay" | "glass" | "copper" | "white" | "red" | "leafy" | "bread" | "liquor";
export interface Pen {
  /** Every y is the BOTTOM of the piece, x and z its centre. */
  box(m: PropMat, w: number, h: number, d: number, x: number, y: number, z: number, ry?: number): void;
  soft(m: PropMat, w: number, h: number, d: number, x: number, y: number, z: number, r?: number, ry?: number): void;
  rod(m: PropMat, r: number, h: number, x: number, y: number, z: number, topRadius?: number): void;
  /** Any other geometry, already centred on its own origin, placed at x,y,z then turned by ry (y axis) and rx. */
  add(m: PropMat, g: THREE.BufferGeometry, x: number, y: number, z: number, ry?: number, rx?: number): void;
}
type Point = [number, number, number];
type Profile = [number, number][];
// Keep bevels and small turned parts inexpensive regardless of the scene Pen's tessellation.
function bevel(p: Pen, m: PropMat, w: number, h: number, d: number, x: number, y: number, z: number, r = .012) {
  p.add(m, new RoundedBoxGeometry(w, h, d, 1, r), x, y + h / 2, z);
}
function turned(p: Pen, m: PropMat, profile: Profile, x: number, y: number, z: number, sides = 12) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), sides);
  g.computeBoundingBox();
  const mid = g.boundingBox!.getCenter(new THREE.Vector3());
  p.add(m, g.translate(-mid.x, -mid.y, -mid.z), x + mid.x, y + mid.y, z + mid.z);
}
function pipe(p: Pen, m: PropMat, radius: number, a: Point, b: Point, top = radius, sides = 8) {
  const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), axis = end.clone().sub(start);
  const g = new THREE.CylinderGeometry(top, radius, axis.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize()));
  const mid = start.lerp(end, .5);
  p.add(m, g, mid.x, mid.y, mid.z);
}
function legs(p: Pen, x: number, z: number, h: number) {
  for (const a of [-x, x]) for (const b of [-z, z]) {
    p.box("black", .052, .028, .052, a, 0, b);
    p.box("steel", .046, h - .027, .046, a, .027, b);
  }
}
function pull(p: Pen, x: number, y: number, z: number, span: number, vertical = false) {
  const dx = vertical ? 0 : span / 2, dy = vertical ? span / 2 : 0;
  for (const s of [-1, 1]) pipe(p, "steelDark", .012, [x+s*dx,y+s*dy,z], [x+s*dx,y+s*dy,z+.04]);
  pipe(p, "steel", .016, [x-dx,y-dy,z+.04], [x+dx,y+dy,z+.04]);
}
function dial(p: Pen, x: number, y: number, z: number) {
  pipe(p, "black", .027, [x,y,z], [x,y,z+.024], .025, 12);
  p.box("pale", .004, .014, .004, x, y+.005, z+.025);
}
export function cookingRange(p: Pen): void {
  legs(p,.52,.31,.13);
  bevel(p,"steelDark",1.18,.63,.72,0,.12,-.018);
  for (const x of [-.294,.294]) {
    bevel(p,"steel",.576,.46,.035,x,.17,.35);
    bevel(p,"black",.425,.222,.012,x,.235,.37);
    pull(p,x,.576,.366,.42);
  }
  bevel(p,"steel",1.2,.12,.77,0,.735,-.015);
  for (let i=0;i<6;i++) dial(p,(i-2.5)*.18,.791,.37);
  for (const x of [-.38,0,.38]) for (const z of [-.18,.17]) {
    turned(p,"black",[[.012,0],[.073,0],[.073,.023],[.06,.032],[.012,.032]],x,.855,z);
    for (const s of [-1,1]) {
      p.box("steelDark",.325,.022,.019,x,.861,z+s*.139);
      p.box("steelDark",.019,.022,.26,x+s*.15,.861,z);
    }
    for (let i=0;i<4;i++) {
      const a = Math.PI*(i+.5)/2;
      p.box("black",.023,.036,.137,x+.121*Math.sin(a),.864,z+.121*Math.cos(a),a);
    }
  }
  bevel(p,"steel",1.19,.142,.034,0,.854,-.383);
}
export function extractorHood(p: Pen): void {
  // Fold the top front edge back, leaving a deep lip over the filter bank.
  const g = new THREE.BoxGeometry(2.4,.43,1), pos = g.attributes.position;
  for (let i=0;i<pos.count;i++) if (pos.getY(i)>0 && pos.getZ(i)>0) pos.setZ(i,.09);
  g.computeVertexNormals();
  p.add("steel",g,0,.335,0);
  for (const z of [-.475,.475]) p.box("steel",2.4,.123,.05,0,0,z);
  for (const x of [-1.175,1.175]) p.box("steel",.05,.123,.90,x,0,0);
  p.box("black",2.30,.024,.88,0,.09,0);
  for (let bay=0;bay<4;bay++) {
    const x=(bay-1.5)*.57;
    for (let i=0;i<10;i++) p.add("steelDark",new THREE.BoxGeometry(.046,.022,.80).rotateZ(.43),x+(i-4.5)*.054,.065,0);
    for (const z of [-.415,.415]) p.box("steel",.55,.028,.037,x,.043,z);
  }
  p.box("steelDark",.70,.036,.49,0,.55,-.17);
  p.box("steel",.66,.465,.45,0,.585,-.17);
}
export function uprightFridge(p: Pen): void {
  legs(p,.55,.30,.125);
  bevel(p,"steelDark",1.30,1.875,.686,0,.125,-.032);
  for (const x of [-.321,.321]) {
    bevel(p,"steel",.632,1.51,.045,x,.158,.322);
    pull(p,x*.24,1.04,.342,.44,true);
  }
  bevel(p,"steel",1.282,.295,.042,0,1.682,.32);
  for (let i=0;i<7;i++) p.box("steelDark",.75,.012,.005,-.19,1.73+i*.027,.343);
  bevel(p,"black",.18,.082,.012,.448,1.805,.346);
  p.box("green",.097,.034,.004,.435,1.83,.354);
}
function pan(p: Pen, x: number, y: number, z: number, w: number, h: number, d: number) {
  p.box("steelDark",w,.014,d,x,y,z);
  for (const s of [-1,1]) {
    p.box("steel",w,h,.014,x,y+.012,z+s*(d-.014)/2);
    p.box("steel",.014,h-.003,d-.028,x+s*(w-.014)/2,y+.012,z);
  }
}
export function prepTable(p: Pen, width = 1.8): void {
  legs(p,width/2-.065,.286,.854);
  bevel(p,"steel",width,.052,.70,0,.848,0);
  p.box("steelDark",width-.10,.04,.58,0,.225,0);
  for (const s of [-1,0,1]) pan(p,s*width*.29,.265,.018,width*.24,.115,.375);
}
export function sinkUnit(p: Pen): void {
  legs(p,.63,.27,.85);
  for (const x of [-.335,.335]) {
    pan(p,x,.615,.045,.65,.267,.50);
    turned(p,"black",[[.008,0],[.043,0],[.038,.004],[.008,.004]],x,.63,.045);
  }
  for (const x of [-.68,0,.68]) p.box("steel",.04,.046,.52,x,.854,.045);
  p.box("steel",1.4,.05,.18,0,.85,-.30);
  p.box("steel",1.4,.09,.096,0,.81,.343);
  bevel(p,"steel",1.4,.225,.032,0,.897,-.374);
  pipe(p,"steel",.021,[0,.9,-.266],[0,1.46,-.266]);
  for (const s of [-1,1]) {
    pipe(p,"steel",.017,[0,.964,-.266],[s*.103,.964,-.266]);
    p.box(s<0?"red":"steelDark",.067,.012,.02,s*.10,.984,-.266);
  }
  let prev: Point = [0,1.46,-.266];
  for (let i=1;i<=10;i++) {
    const a=Math.PI*i/10, next: Point=[0,1.46+.18*Math.sin(a),-.126-.14*Math.cos(a)];
    pipe(p,"steelDark",.014,prev,next); prev=next;
  }
  pipe(p,"black",.022,prev,[0,1.27,.043]);
  pipe(p,"steel",.025,[0,1.27,.043],[0,1.236,.05],.04);
}
export function fryer(p: Pen): void {
  legs(p,.245,.278,.12);
  bevel(p,"steelDark",.60,.695,.67,0,.114,-.018);
  bevel(p,"steel",.57,.59,.025,0,.15,.324); pull(p,0,.675,.335,.19);
  pan(p,0,.793,-.014,.60,.096,.68);
  bevel(p,"steel",.59,.18,.095,0,.88,-.306);
  for (const x of [-.143,.143]) {
    dial(p,x,.983,-.258);
    // Wire baskets: exposed mesh, rim and insulated lift handle.
    for (const s of [-1,1]) {
      p.box("steel",.223,.012,.012,x,.903,s*.183);
      p.box("steel",.012,.012,.362,x+s*.106,.906,0);
      for (let i=0;i<7;i++) p.box("steelDark",.008,.078,.008,x+(i-3)*.032,.83,s*.183);
    }
    for (let i=0;i<6;i++) p.box("steel",.214,.006,.009,x,.828,(i-2.5)*.067);
    pipe(p,"steel",.009,[x,.90,.18],[x,.975,.263]);
    pipe(p,"black",.019,[x,.975,.263],[x,1.012,.352]);
  }
}
export function passShelf(p: Pen, width = 2.4): void {
  legs(p,width/2-.055,.17,.77);
  for (const y of [.43,.765]) bevel(p,"steel",width,.035,.44,0,y,0);
  p.box("steelDark",width-.08,.023,.021,0,.45,.221);
  for (let i=0;i<7;i++) {
    const h=.084+(i*7%5)*.013;
    p.add("white",new THREE.BoxGeometry(.073,h,.003).rotateZ(.035*Math.sin(i*2)),(i-3)*width*.103,.45-h/2,.224+i%2*.003);
  }
  for (const x of [-width*.25,width*.25]) {
    pipe(p,"black",.009,[x,.34,0],[x,.43,0]);
    turned(p,"copper",[[.106,0],[.109,.009],[.061,.076],[.023,.097],[0,.097]],x,.248,0,20);
    turned(p,"amber",[[0,0],[.080,0],[.088,.014]],x,.255,0,16);
  }
}
export function barCounter(p: Pen, width = 3.6): void {
  p.box("trim",width-.13,.105,.48,0,0,-.045);
  bevel(p,"wood",width-.06,.924,.53,0,.10,-.044);
  const n=Math.min(100,Math.max(1,Math.floor(width/.055))), pitch=(width-.095)/n;
  for (let i=0;i<n;i++) p.box("wood",pitch*.72,.804,.025,(i+.5-n/2)*pitch,.156,.227);
  for (const y of [.115,.955]) p.box("trim",width-.06,.041,.029,0,y,.229);
  bevel(p,"pale",width,.058,.65,0,1.022,-.025);
  const end=width/2-.095;
  for (const x of [-end,0,end]) pipe(p,"copper",.013,[x,.218,.22],[x,.218,.331]);
  pipe(p,"copper",.019,[-end,.218,.331],[end,.218,.331],.019,16);
}
function glass(p: Pen, x: number, y: number, z: number, wine: boolean, sides = wine ? 12 : 10) {
  const profile: Profile = wine
    ? [[0,0],[.032,0],[.032,.004],[.004,.009],[.004,.077],[.027,.093],[.041,.122],[.034,.178],[.031,.178],[.037,.123],[.023,.099],[0,.089]]
    : [[0,0],[.029,0],[.036,.094],[.033,.094],[.026,.012],[0,.012]];
  turned(p,"glass",profile,x,y,z,sides);
}
export function backBar(p: Pen, width = 3.2): void {
  p.box("trim",width-.10,.09,.42,0,0,0);
  bevel(p,"wood",width-.032,.792,.47,0,.086,-.012);
  const doors=Math.max(2,Math.round(width/.52)), bay=(width-.064)/doors;
  for (let i=0;i<doors;i++) {
    const x=(i+.5-doors/2)*bay;
    p.box("wood",bay-.009,.707,.023,x,.125,.23);
    pull(p,x+(i%2?-.33:.33)*bay,.712,.24,.092,true);
  }
  bevel(p,"pale",width,.045,.50,0,.875,0);
  for (const x of [-1,1]) p.box("trim",.03,1.28,.225,x*(width/2-.028),.92,-.105);
  let seed=79;
  const random=()=>{ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed/4294967296; };
  const finishes: PropMat[]=["green","liquor","amber","glass"];
  for (const y of [1.04,1.435,1.83]) {
    p.box("wood",width,.033,.275,0,y,-.078);
    p.box("copper",width-.012,.009,.009,0,y+.016,.062);
    for (let i=0;i<16;i++) {
      const x=(i+.5-8+(random()-.5)*.31)*(width-.12)/16, z=-.08+(random()-.5)*.095, base=y+.033;
      if (random()<.24) { glass(p,x,base,z,random()<.52,8); continue; }
      const h=.19+.13*random(), r=.031+.018*random(), neck=r*(.31+.13*random());
      turned(p,finishes[Math.floor(random()*4)],[[0,0],[r*.91,0],[r,.009],[r,h*.60],[r*.88,h*.69],[neck,h*.75],[neck,h],[0,h]],x,base,z,8);
      turned(p,random()<.65?"pale":"clay",[[r+.002,0],[r+.002,h*.22]],x,base+h*.22,z,8);
      turned(p,random()<.55?"trim":"copper",[[neck+.002,0],[neck+.002,.015],[0,.015]],x,base+h-.012,z,8);
    }
  }
}
export function hostStand(p: Pen): void {
  bevel(p,"trim",.61,.069,.43,0,0,0);
  bevel(p,"wood",.59,.962,.41,0,.065,0);
  for (const x of [-.254,.254]) p.box("copper",.008,.85,.005,x,.107,.207);
  const slope=-.14;
  p.add("wood",new THREE.BoxGeometry(.68,.046,.50),0,1.035,0,0,slope);
  // Book opens towards the host behind the desk. Separate leaves rise off the centre binding.
  p.add("green",new THREE.BoxGeometry(.35,.013,.215),0,1.072,.029,0,slope);
  for (const s of [-1,1]) {
    const leaf=new THREE.BoxGeometry(.164,.017,.201).rotateZ(s*.061).rotateX(slope);
    p.add("pale",leaf,s*.085,1.085,.029);
  }
  p.add("clay",new THREE.BoxGeometry(.009,.003,.15),.027,1.093,.049,0,slope);
}
export function networkRack(p: Pen): void {
  bevel(p,"black",.60,.083,.60,0,0,0);
  for (const x of [-.278,.278]) for (const z of [-.271,.271]) p.box("steelDark",.033,1.48,.038,x,.077,z);
  bevel(p,"black",.60,.045,.60,0,1.555,0);
  for (const x of [-.251,.251]) {
    p.box("steelDark",.022,1.44,.022,x,.10,.244);
    for (let i=0;i<31;i++) p.box("black",.008,.010,.004,x,.14+i*.045,.257);
  }
  bevel(p,"black",.47,.31,.44,0,.083,.01);
  for (let i=0;i<12;i++) p.box("steelDark",.010,.18,.005,-.199+i*.023,.143,.232);
  p.box("green",.069,.036,.006,.144,.271,.232);
  p.box("steelDark",.505,.024,.53,0,.616,0);
  // Bare equipment fascias. All patching is above the switch.
  for (const [y,h] of [[.95,.09],[1.20,.045],[1.396,.059]]) p.box("black",.4826,h,.43,0,y,.047);
  for (let i=0;i<16;i++) {
    const x=(i-7.5)*.027;
    p.box("steelDark",.020,.018,.009,x,1.415,.265);
    if (i%3===0) {
      const pts=[new THREE.Vector3(x,1.421,.27),new THREE.Vector3(x,1.36,.29),new THREE.Vector3(x+.035,1.316,.292),new THREE.Vector3(x+.047,1.394,.246)];
      const g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),10,.004,5,false);
      g.computeBoundingBox(); const c=g.boundingBox!.getCenter(new THREE.Vector3());
      p.add(i%2?"green":"copper",g.translate(-c.x,-c.y,-c.z),c.x,c.y,c.z);
    }
  }
}
export function booth(p: Pen, width = 1.6): void {
  bevel(p,"trim",width-.095,.26,.50,0,0,-.022);
  bevel(p,"wood",width,.107,.61,0,.25,0);
  bevel(p,"green",width-.012,.137,.55,0,.35,.03,.046);
  bevel(p,"wood",width,.692,.085,0,.354,-.262);
  const n=Math.min(30,Math.max(2,Math.round(width/.13))), pitch=(width-.034)/n;
  for (let i=0;i<n;i++) {
    const g=new RoundedBoxGeometry(pitch-.004,.602,.106,1,.036).rotateX(-.087);
    p.add("green",g,(i+.5-n/2)*pitch,.745,-.206);
  }
}
function cup(p: Pen, x: number, y: number, z: number) {
  turned(p,"white",[[0,0],[.025,0],[.036,.053],[.033,.053],[.022,.01],[0,.01]],x,y,z,10);
  p.add("white",new THREE.TorusGeometry(.014,.004,5,10),x+.035,y+.031,z);
}
export function espressoMachine(p: Pen): void {
  legs(p,.31,.181,.045);
  bevel(p,"steelDark",.75,.059,.46,0,.043,0);
  bevel(p,"green",.728,.286,.155,0,.098,-.145);
  bevel(p,"steel",.75,.139,.407,0,.324,-.019);
  for (const x of [-.17,.17]) {
    pipe(p,"steelDark",.043,[x,.28,.09],[x,.326,.09],.054);
    pipe(p,"steel",.012,[x,.292,.09],[x+.049,.288,.157]);
    pipe(p,"black",.014,[x+.049,.288,.157],[x+.096,.285,.216]);
    pipe(p,"steel",.029,[x,.398,.18],[x,.398,.19]);
    pipe(p,"pale",.023,[x,.398,.19],[x,.398,.194]);
    p.box("black",.004,.015,.003,x,.397,.196);
    cup(p,x,.463,-.065);
  }
  for (const s of [-1,1]) {
    const x=s*.301;
    pipe(p,"black",.013,[x,.34,.036],[x+s*.031,.23,.102]);
    pipe(p,"steel",.007,[x+s*.031,.23,.102],[x+s*.039,.156,.084]);
  }
  for (let i=0;i<8;i++) p.box("steel",.66,.007,.009,0,.102,.005+i*.026);
}
export function coffeeGrinder(p: Pen): void {
  bevel(p,"black",.20,.032,.282,0,0,0);
  bevel(p,"steelDark",.152,.235,.154,0,.03,-.05);
  turned(p,"trim",[[.067,0],[.079,.014],[.071,.036]],0,.264,-.045);
  turned(p,"glass",[[.040,0],[.091,.099],[.096,.207],[.092,.207],[.087,.10],[.037,.006]],0,.297,-.045,16);
  turned(p,"liquor",[[.035,0],[.084,.099],[.086,.13],[0,.143]],0,.302,-.045);
  turned(p,"black",[[.098,0],[.099,.012],[.083,.021],[0,.021]],0,.504,-.045,16);
  pipe(p,"steel",.029,[0,.222,.022],[0,.172,.084],.024);
  for (const x of [-.034,.034]) p.box("steel",.012,.012,.085,x,.105,.056);
}
export function receiptPrinter(p: Pen): void {
  bevel(p,"black",.15,.112,.20,0,0,0,.012);
  // Two roll-cover lips form an actual recessed paper exit at the top.
  bevel(p,"trim",.146,.03,.113,0,.11,-.0415,.005);
  bevel(p,"trim",.146,.03,.065,0,.11,.0665,.005);
  for (const x of [-.068,.068]) p.box("trim",.010,.025,.021,x,.112,.024);
  p.box("green",.009,.003,.004,.052,.133,.025);
}
export function cashDrawer(p: Pen): void {
  bevel(p,"black",.41,.10,.408,0,0,-.006,.007);
  bevel(p,"steelDark",.397,.075,.012,0,.012,.204);
  p.box("black",.153,.014,.005,0,.058,.212);
  pipe(p,"steel",.010,[.15,.044,.21],[.15,.044,.213]);
  p.box("black",.003,.010,.003,.15,.039,.214);
}
export function cardTerminal(p: Pen): void {
  bevel(p,"black",.09,.027,.165,0,0,0);
  const tilt=.19;
  const top=(m: PropMat,w: number,h: number,d: number,x: number,lift: number,z: number)=>{
    p.add(m,new RoundedBoxGeometry(w,h,d,1,.0025),x,.034+lift*Math.cos(tilt)-z*Math.sin(tilt),lift*Math.sin(tilt)+z*Math.cos(tilt),0,tilt);
  };
  top("trim",.094,.019,.17,0,0,0);
  top("glass",.074,.004,.060,0,.012,-.043);
  for (let row=0;row<4;row++) for (let col=0;col<3;col++) {
    const color: PropMat=row<3?"steelDark":(["red","amber","green"] as const)[col];
    // Flat keytops sit proud of the tilted keypad.
    p.add(color,new THREE.BoxGeometry(.017,.005,.011),(col-1)*.023,.046-(.004+row*.018)*Math.sin(tilt),.006+row*.018,0,tilt);
  }
}
export function glassRow(p: Pen): void {
  for (let i=0;i<6;i++) glass(p,(i-2.5)*.097,0,(i%2-.5)*.012,i%2===0);
}
function plate(p: Pen, x=0, z=0) {
  turned(p,"white",[[0,0],[.078,0],[.081,.004],[.128,.011],[.138,.018],[.136,.022],[.125,.020],[.089,.010],[0,.010]],x,0,z,24);
}
function oval(p: Pen, m: PropMat, x: number, y: number, z: number, rx: number, ry: number, rz: number, turn=0) {
  p.add(m,new THREE.SphereGeometry(1,10,6).scale(rx,ry,rz),x,y,z,turn);
}
function greens(p: Pen, x: number, y: number, z: number) {
  for (let i=0;i<7;i++) {
    const a=i*2.4, d=.009*Math.sqrt(i);
    oval(p,i%3?"leafy":"green",x+d*Math.cos(a),y+.007+(i%2)*.003,z+d*Math.sin(a),.013,.008,.023,a);
  }
}
export function platedMeal(p: Pen, kind: 0 | 1 | 2): void {
  plate(p);
  if (kind===0) {
    oval(p,"bread",-.013,.028,.029,.092,.018,.032,.18);
    for (let i=0;i<5;i++) p.box("liquor",.005,.003,.029,(i-2)*.024-.014,.042-Math.abs(i-2)*.002,.029+(2-i)*.004,.44);
    // A fanned tail, a lemon wheel and a cluster of greens distinguish the fish plate.
    for (const s of [-1,1]) oval(p,"clay",.082,.024,.010+s*.009,.024,.006,.009,s*.48);
    greens(p,-.021,.014,-.060);
    turned(p,"amber",[[0,0],[.024,0],[.024,.008],[0,.008]],.067,.014,-.047);
    turned(p,"pale",[[0,0],[.020,0],[.020,.002],[0,.002]],.067,.022,-.047);
  } else if (kind===1) {
    oval(p,"pale",-.048,.040,-.008,.060,.030,.070);
    for (let i=0;i<18;i++) {
      const a=i*2.4, d=Math.sqrt((i+.5)/18);
      p.box("white",.003,.004,.008,-.048+.053*d*Math.cos(a),.040+.030*Math.sqrt(1-.8*d*d),-.008+.062*d*Math.sin(a),a);
    }
    oval(p,"clay",.048,.020,.009,.060,.012,.075);
    for (let i=0;i<7;i++) {
      const a=i*2.4, d=.016*Math.sqrt(i);
      oval(p,i%3?"liquor":"amber",.047+d*Math.cos(a),.034,.009+d*Math.sin(a),.017,.013,.021,a);
    }
    greens(p,.009,.015,-.074);
  } else {
    const x=-.045;
    turned(p,"bread",[[0,0],[.05,0],[.054,.008],[.054,.022],[0,.022]],x,.012,0,16);
    oval(p,"liquor",x,.044,0,.056,.015,.055);
    p.box("amber",.088,.005,.084,x,.053,0,.34);
    turned(p,"red",[[.046,0],[.047,.009],[0,.009]],x,.06,0);
    for (let i=0;i<5;i++) oval(p,"leafy",x+.034*Math.cos(i*1.26),.072,.034*Math.sin(i*1.26),.028,.006,.022,i);
    turned(p,"bread",[[.054,0],[.057,.009],[.051,.024],[.035,.034],[.017,.038],[0,.039]],x,.075,0,18);
    for (let i=0;i<8;i++) {
      const a=i*2.4, d=.011*Math.sqrt(i);
      p.box("pale",.002,.002,.005,x+d*Math.cos(a),.113-d*.18,d*Math.sin(a),a);
    }
    for (let i=0;i<10;i++) p.box(i%3?"bread":"amber",.009,.009,.064+(i%3)*.008,.037+(i%5)*.013,.016+Math.floor(i/5)*.010,(i%3-1)*.023,.31*Math.sin(i*2));
  }
}
/** Cutlery and a glass, with an empty plate and napkin unless the meal is already served. */
export function tableSetting(p: Pen, served = false): void {
  if (!served) {
    plate(p,0,.015);
    p.box("green",.068,.008,.145,-.012,.019,.016,-.16);
    p.box("green",.026,.004,.141,.006,.027,.019,-.16);
  }
  for (const x of [-.161,.161]) bevel(p,"steel",.015,.006,.109,x,0,.077,.0025);
  p.box("steel",.009,.004,.045,-.161,.002,.003);
  p.box("steel",.023,.004,.017,-.161,.003,-.024);
  for (let i=0;i<4;i++) p.box("steel",.003,.004,.029,-.161+(i-1.5)*.006,.004,-.047);
  bevel(p,"steel",.019,.004,.099,.158,.002,-.026,.0018);
  glass(p,.126,0,-.117,false);
}
export function condiments(p: Pen): void {
  bevel(p,"wood",.211,.013,.103,0,0,0,.005);
  for (const s of [-1,1]) {
    const x=s*.067;
    turned(p,"glass",[[0,0],[.022,0],[.024,.008],[.023,.059],[.017,.07],[0,.07]],x,.013,0);
    turned(p,s<0?"white":"liquor",[[.018,0],[.019,.046],[0,.047]],x,.020,0);
    turned(p,"steel",[[.019,0],[.020,.008],[.014,.014],[0,.014]],x,.080,0);
    for (const dx of [-.007,0,.007]) p.box("black",.003,.002,.003,x+dx,.094,0);
  }
  turned(p,"green",[[0,0],[.026,0],[.028,.012],[.028,.096],[.013,.11],[.011,.154],[0,.154]],0,.013,0);
  turned(p,"copper",[[.013,0],[.013,.018],[0,.018]],0,.158,0);
}
export function cakeDome(p: Pen): void {
  turned(p,"white",[[0,0],[.094,0],[.092,.009],[.034,.023],[.025,.067],[.147,.081],[.154,.09],[.15,.095],[0,.095]],0,0,0,20);
  for (const [m,y,h] of [["bread",.095,.027],["pale",.122,.009],["bread",.131,.029],["white",.16,.012]] as const) {
    turned(p,m,[[.108,0],[.108,h],[0,h]],0,y,0,16);
  }
  for (let i=0;i<7;i++) p.add("red",new THREE.SphereGeometry(.010,8,4),.073*Math.cos(i*.898),.181,.073*Math.sin(i*.898));
  turned(p,"glass",[[.14,0],[.144,.009],[.142,.073],[.132,.111],[.11,.139],[.075,.158],[.036,.169],[0,.171]],0,.095,0,20);
  turned(p,"copper",[[.012,0],[.011,.012],[.021,.018],[.019,.028],[0,.032]],0,.265,0);
}
