/* ============ TÉLÉPHONE : aide à la visée, tir automatique, plein écran ============ */
var autoF=false;
const los=(a,b)=>{const d=b.clone().sub(a),l=d.length();return wallDist(a,d.multiplyScalar(1/l),l)>=l-.6};
function assist(dt){autoF=false;if(!mob()||!P||P.dead||paused)return;const e=eyeP(),mel=P.char==="dydy"&&P.w===0||P.brute>0,range=mel?5.2:42;let best=null,bk=1e9;
 for(const u of foesOf(0)){const m=mid(u);if(u.headY)m.y=u.pos.y+u.h*.62;const dx=m.x-e.x,dy=m.y-e.y,dz=m.z-e.z,h=Math.hypot(dx,dz),l=Math.hypot(h,dy);if(l>range+u.r)continue;let ay=Math.atan2(-dx,-dz)-P.yaw;ay=Math.atan2(Math.sin(ay),Math.cos(ay));const ap=Math.atan2(dy,h)-P.pitch,a=Math.hypot(ay,ap),w=Math.atan2(u.r+.25,l);if(a>.34+w)continue;const s=a+l*.004;if(s<bk&&los(e,m)){bk=s;best={ay,ap,a,w,l}}}
 if(!best)return;if(OPT.aide){const on=firing||drag||OPT.auto?1:0,k=ease((best.a<best.w?3.2:5.5)*(mel?1.5:1),dt)*on;P.yaw+=best.ay*k;P.pitch=clamp(P.pitch+best.ap*k*.8,-1.45,1.45)}
 if(OPT.auto&&!P.guarding&&best.a<best.w*(mel?3:1.25)+(mel?.25:.015)&&!(P.char==="mk"&&P.alt))autoF=true}
function wide(){if(!mob())return;try{const d=document.documentElement,p=!document.fullscreenElement&&d.requestFullscreen&&d.requestFullscreen({navigationUI:"hide"});if(p)p.then(()=>screen.orientation&&screen.orientation.lock&&screen.orientation.lock("landscape").catch(()=>{})).catch(()=>{})}catch(e){}}
$("go").addEventListener("click",wide);$("cont").addEventListener("click",wide);$("nnew").addEventListener("click",wide);$("njoin").addEventListener("click",wide);
for(const[id,k]of[["aide","aide"],["auto","auto"]])$(id).onchange=e=>{OPT[k]=e.target.checked;store.set("opt",OPT)};
{const f=hurtP;hurtP=(d,o)=>{const r=f(d,o);if(r>0&&mob()&&navigator.vibrate)try{navigator.vibrate(Math.min(60,15+r))}catch(e){}return r}}
for(const e of["gesturestart","dblclick"])document.addEventListener(e,q=>q.preventDefault());
/* ---- Sculptures déjà calculées : le site les télécharge au lieu de les recalculer ---- */
async function readySculpt(names,q,tickF){if(!/^http/.test(location.protocol)||typeof DecompressionStream==="undefined"||!SCULPT.includes(q))return false;try{const r=await fetch("sculptures-"+q+".bin");if(!r.ok)return false;const buf=await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),n=new DataView(buf).getUint32(0,true),H=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n)));let o=4+n;o+=(4-o%4)%4;let i=0;
  for(const f of H){const F=FIGS[f.n],N=f.v,g=new THREE.BufferGeometry(),take=(T,l)=>{const a=new T(buf,o,l);o+=a.byteLength;o+=(4-o%4)%4;return a};const p=take(Uint16Array,N*3),pos=new Float32Array(N*3);for(let k=0;k<N*3;k++)pos[k]=f.lo[k%3]+p[k]/65535*f.sz[k%3];const c=take(Uint8Array,N*3),col=new Float32Array(N*3);for(let k=0;k<N*3;k++)col[k]=(c[k]/255)**2;
   const A=(k,a,s,z)=>g.setAttribute(k,new THREE.BufferAttribute(a,s,z));A("position",pos,3);A("color",col,3);A("normal",take(Int8Array,N*3),3,true);A("aMat",Float32Array.from(take(Uint8Array,N*4),v=>v/127.5),4);A("skinIndex",take(Uint8Array,N*4),4);A("skinWeight",take(Uint8Array,N*4),4,true);g.setIndex(new THREE.BufferAttribute(take(N>65535?Uint32Array:Uint16Array,f.i),1));g.computeBoundingSphere();F.ix={};F.bones.forEach((b,j)=>F.ix[b[0]]=j);F.geo=g;tickF(++i/H.length)}
  return names.every(n=>FIGS[n].geo)}catch(e){console.warn("sculptures",e);return false}}
