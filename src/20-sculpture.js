/* ============ SCULPTURE : formes fondues par champ de distance, maillage lisse, peau attachée au squelette ============ */
let RESK=1; // plus grand = modèles plus légers (téléphones)
const rotM=r=>{const e=new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r[0],r[1],r[2])).elements;return[e[0],e[1],e[2],e[4],e[5],e[6],e[8],e[9],e[10]]}; // colonnes = axes locaux
const cap=(a,b,r1,r2=r1,o={})=>({t:0,a,b,r1,r2,...o});
const ell=(c,r,o={})=>({t:1,c,r,...o});
const bx=(c,h,rd=.01,o={})=>({t:2,c,h:h.map(v=>Math.max(.0005,v-rd)),rd,...o});
const tor=(c,R,r,o={})=>({t:3,c,R,r,...o}); // axe Y local
const cyl=(c,r,h,rd=.01,o={})=>({t:4,c,r:r-rd,h:h-rd,rd,...o});
const oct=(c,r,o={})=>({t:5,c,r,...o}); // r=[x,y,z]
// suite de capsules le long d'une courbe
function curve(pts,r0,r1,n,o={},f){const c=new THREE.CatmullRomCurve3(pts.map(p=>V(...p))),L=[],R=f||(t=>mix(r0,r1,t)),P=c.getPoints(n);for(let i=0;i<n;i++){const a=i/n,b=(i+1)/n,q=typeof o==="function"?o((a+b)/2):o;L.push(cap(P[i].toArray(),P[i+1].toArray(),R(a),R(b),q))}return L}
function prep(p){if(p.t===0){const d=[p.b[0]-p.a[0],p.b[1]-p.a[1],p.b[2]-p.a[2]];p.d=d;p.dd=d[0]*d[0]+d[1]*d[1]+d[2]*d[2]||1e-9;const r=Math.max(p.r1,p.r2);p.lo=[0,1,2].map(i=>Math.min(p.a[i],p.b[i])-r);p.hi=[0,1,2].map(i=>Math.max(p.a[i],p.b[i])+r)}
 else{p.m=p.rot?rotM(p.rot):null;let e;if(p.t===1||p.t===5)e=p.r.slice();else if(p.t===2)e=p.h.map(v=>v+p.rd);else if(p.t===3)e=[p.R+p.r,p.r,p.R+p.r];else e=[p.r+p.rd,p.h+p.rd,p.r+p.rd];
  if(p.m){const m=p.m;e=[0,1,2].map(i=>Math.abs(m[i])*e[0]+Math.abs(m[3+i])*e[1]+Math.abs(m[6+i])*e[2])}p.lo=[0,1,2].map(i=>p.c[i]-e[i]);p.hi=[0,1,2].map(i=>p.c[i]+e[i])}return p}
function dist(p,x,y,z){if(p.t===0){const a=p.a,d=p.d,ax=x-a[0],ay=y-a[1],az=z-a[2];let h=(ax*d[0]+ay*d[1]+az*d[2])/p.dd;h=h<0?0:h>1?1:h;const qx=ax-d[0]*h,qy=ay-d[1]*h,qz=az-d[2]*h;return Math.sqrt(qx*qx+qy*qy+qz*qz)-(p.r1+(p.r2-p.r1)*h)}
 x-=p.c[0];y-=p.c[1];z-=p.c[2];if(p.m){const m=p.m,a=x*m[0]+y*m[1]+z*m[2],b=x*m[3]+y*m[4]+z*m[5];z=x*m[6]+y*m[7]+z*m[8];x=a;y=b}
 if(p.t===1){const r=p.r,a=x/r[0],b=y/r[1],c=z/r[2],k0=Math.sqrt(a*a+b*b+c*c),d=a/r[0],e=b/r[1],f=c/r[2],k1=Math.sqrt(d*d+e*e+f*f);return k1<1e-6?-Math.min(r[0],r[1],r[2]):k0*(k0-1)/k1}
 if(p.t===2){const a=Math.abs(x)-p.h[0],b=Math.abs(y)-p.h[1],c=Math.abs(z)-p.h[2],A=a>0?a:0,B=b>0?b:0,C=c>0?c:0;return Math.sqrt(A*A+B*B+C*C)+Math.min(Math.max(a,b,c),0)-p.rd}
 if(p.t===3){const q=Math.sqrt(x*x+z*z)-p.R;return Math.sqrt(q*q+y*y)-p.r}
 if(p.t===4){const a=Math.sqrt(x*x+z*z)-p.r,b=Math.abs(y)-p.h,A=a>0?a:0,B=b>0?b:0;return Math.sqrt(A*A+B*B)+Math.min(Math.max(a,b),0)-p.rd}
 const r=p.r;return(Math.abs(x)/r[0]+Math.abs(y)/r[1]+Math.abs(z)/r[2]-1)*Math.min(r[0],r[1],r[2])*.7}
function field(ps,cuts,k,x,y,z){let d=1e9;for(let i=0;i<ps.length;i++){const e=dist(ps[i],x,y,z);if(d>1e8)d=e;else{const q=k-Math.abs(d-e);d=Math.min(d,e)-(q>0?q*q/(4*k):0)}}
 for(let i=0;i<cuts.length;i++){const e=-dist(cuts[i],x,y,z)+0,c=cuts[i].k||.006,q=c-Math.abs(d-e);d=Math.max(d,e)+(q>0?q*q/(4*c):0)}return d}
/* Une couche : {p:[formes], cut:[formes], k:fondu, res:finesse, col, m:[rugosité,métal,lueur], bone, sk:douceur des articulations} */
function meshLayer(L,out){const ps=L.p.flat(9).filter(Boolean).map(prep),cuts=(L.cut||[]).flat(9).map(prep),k=L.k||.0001,h=(L.res||.014)*RESK;
 const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const p of ps)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p.lo[i]);hi[i]=Math.max(hi[i],p.hi[i])}
 for(let i=0;i<3;i++){lo[i]-=h*2.3+k*.3;hi[i]+=h*2.3+k*.3}const n=[0,1,2].map(i=>Math.ceil((hi[i]-lo[i])/h)+1),[nx,ny,nz]=n,F=new Float32Array(nx*ny*nz).fill(1),B=6,sx=1,sy=nx,sz=nx*ny;
 for(let bz=0;bz<nz;bz+=B)for(let by=0;by<ny;by+=B)for(let bxx=0;bxx<nx;bxx+=B){const cx=lo[0]+(bxx+B/2)*h,cy=lo[1]+(by+B/2)*h,cz=lo[2]+(bz+B/2)*h,hd=h*B*.95;let dm=1e9;const ds=ps.map(p=>{const d=dist(p,cx,cy,cz);if(d<dm)dm=d;return d});
  if(dm>hd*1.35+k*.4)continue;const act=ps.filter((p,i)=>ds[i]<dm+hd*2.4+k);const ca=cuts.filter(p=>dist(p,cx,cy,cz)<hd*1.5);
  for(let z=bz;z<Math.min(nz,bz+B);z++)for(let y=by;y<Math.min(ny,by+B);y++)for(let x=bxx;x<Math.min(nx,bxx+B);x++)F[x+y*sy+z*sz]=field(act,ca,k,lo[0]+x*h,lo[1]+y*h,lo[2]+z*h)}
 const id=new Int32Array(nx*ny*nz).fill(-1),base=out.pos.length/3;let cnt=0;const c8=[0,sx,sy,sx+sy,sz,sx+sz,sy+sz,sx+sy+sz],E=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
 const cols=ps.map(p=>lin(p.col===undefined?(L.col===undefined?0xffffff:L.col):p.col)),mats=ps.map(p=>p.m2||L.m||[.6,0,0]),bones=ps.map(p=>p.bone===undefined?(L.bone||0):p.bone),bl=L.sk||.035,cb=L.cb||.006;
 for(let z=0;z<nz-1;z++)for(let y=0;y<ny-1;y++)for(let x=0;x<nx-1;x++){const o=x+y*sy+z*sz;let m=0;for(let i=0;i<8;i++)if(F[o+c8[i]]<0)m|=1<<i;if(!m||m===255)continue;
  let px=0,py=0,pz=0,c=0;for(const[a,b]of E){if((m>>a&1)===(m>>b&1))continue;const fa=F[o+c8[a]],fb=F[o+c8[b]],t=fa/(fa-fb);px+=mix(a&1,b&1,t);py+=mix(a>>1&1,b>>1&1,t);pz+=mix(a>>2,b>>2,t);c++}
  px=lo[0]+(x+px/c)*h;py=lo[1]+(y+py/c)*h;pz=lo[2]+(z+pz/c)*h;const act=ps.filter(p=>px>p.lo[0]-k-h*2&&px<p.hi[0]+k+h*2&&py>p.lo[1]-k-h*2&&py<p.hi[1]+k+h*2&&pz>p.lo[2]-k-h*2&&pz<p.hi[2]+k+h*2);const A=act.length?act:ps,e=h*.35;let gx=0,gy=1,gz=0;
  const grad=()=>{gx=field(A,cuts,k,px+e,py,pz)-field(A,cuts,k,px-e,py,pz);gy=field(A,cuts,k,px,py+e,pz)-field(A,cuts,k,px,py-e,pz);gz=field(A,cuts,k,px,py,pz+e)-field(A,cuts,k,px,py,pz-e);const l=Math.hypot(gx,gy,gz)||1;gx/=l;gy/=l;gz/=l};
  for(let i=0;i<2;i++){grad();const d=clamp(field(A,cuts,k,px,py,pz),-h*.6,h*.6);px-=gx*d*.9;py-=gy*d*.9;pz-=gz*d*.9}grad();
  id[o]=base+cnt++;out.pos.push(px,py,pz);out.nor.push(gx,gy,gz);
  // couleur, matière et os : moyenne pondérée des formes les plus proches
  let dm=1e9;const ds=ps.map(p=>{const d=dist(p,px,py,pz);if(d<dm)dm=d;return d});let r=0,g=0,b=0,m0=0,m1=0,m2=0,w=0;const bw=new Map();
  for(let i=0;i<ps.length;i++){const q=ds[i]-dm;if(q<cb*6){const v=Math.exp(-q/cb);r+=cols[i].r*v;g+=cols[i].g*v;b+=cols[i].b*v;m0+=mats[i][0]*v;m1+=mats[i][1]*v;m2+=(mats[i][2]||0)*v;w+=v}if(q<bl*5){const v=Math.exp(-q/bl);bw.set(bones[i],Math.max(bw.get(bones[i])||0,v))}}
  out.col.push(r/w,g/w,b/w);out.mat.push(m0/w,m1/w,m2/w,1);const bs=[...bw].sort((a,b)=>b[1]-a[1]).slice(0,4);let s=0;bs.forEach(q=>s+=q[1]);for(let i=0;i<4;i++){out.si.push(bs[i]?bs[i][0]:0);out.sw.push(bs[i]?bs[i][1]/s:0)}}
 const q=(a,b,c,d,f)=>{if(a<0||b<0||c<0||d<0)return;f?out.idx.push(a,b,c,a,c,d):out.idx.push(a,c,b,a,d,c)};
 for(let z=1;z<nz-1;z++)for(let y=1;y<ny-1;y++)for(let x=1;x<nx-1;x++){const o=x+y*sy+z*sz,s=F[o]<0;
  if(s!==(F[o+sx]<0))q(id[o-sy-sz],id[o-sz],id[o],id[o-sy],s);if(s!==(F[o+sy]<0))q(id[o-sx-sz],id[o-sx],id[o],id[o-sz],s);if(s!==(F[o+sz]<0))q(id[o-sx-sy],id[o-sy],id[o],id[o-sx],s)}
 return{ps,cuts,k}}
/* Pan de tissu : f(u,v) donne la position ; peut suivre une chaîne d'os selon v */
function meshSheet(S,out){const nu=S.nu||24,nv=S.nv||30,base=out.pos.length/3,P=[];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++)P.push(S.f(i/nu,j/nv));
 const at=(i,j)=>P[clamp(j,0,nv)*(nu+1)+clamp(i,0,nu)];for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){const p=at(i,j),a=at(i-1,j),b=at(i+1,j),c=at(i,j-1),d=at(i,j+1),n=V(b[0]-a[0],b[1]-a[1],b[2]-a[2]).cross(V(d[0]-c[0],d[1]-c[1],d[2]-c[2])).normalize();
  const u=i/nu,v=j/nv,cc=lin(S.c(u,v)),mm=S.mm?S.mm(u,v):(S.m||[.8,0,0]);out.pos.push(...p);out.nor.push(n.x,n.y,n.z);out.col.push(cc.r,cc.g,cc.b);out.mat.push(mm[0],mm[1],mm[2]||0,1);
  const B=S.bones,t=v*(B.length-1),k=Math.min(B.length-1,Math.floor(t)),fr=t-k;out.si.push(B[k],B[Math.min(B.length-1,k+1)],0,0);out.sw.push(1-fr,fr,0,0)}
 for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=base+j*(nu+1)+i,b=a+nu+1;out.idx.push(a,b,a+1,b,b+1,a+1)}}
function sculpt(layers){const o={pos:[],nor:[],col:[],mat:[],si:[],sw:[],idx:[]},done=[];for(const L of layers.flat(5).filter(Boolean))L.f?meshSheet(L,o):done.push(meshLayer(L,o));
 // ombre de contact cuite dans la peau
 const n=o.pos.length/3;for(let i=0;i<n;i++){const x=o.pos[i*3],y=o.pos[i*3+1],z=o.pos[i*3+2],a=o.nor[i*3],b=o.nor[i*3+1],c=o.nor[i*3+2];let oc=0;for(const h of[.03,.09]){const X=x+a*h,Y=y+b*h,Z=z+c*h;let d=h;for(const L of done)for(const p of L.ps){if(X<p.lo[0]-h||X>p.hi[0]+h||Y<p.lo[1]-h||Y>p.hi[1]+h||Z<p.lo[2]-h||Z>p.hi[2]+h)continue;const e=dist(p,X,Y,Z);if(e<d)d=e}oc+=(h-Math.max(0,d))/h*.5}o.mat[i*4+3]=clamp(1-oc*.95,.12,1)}
 const g=new THREE.BufferGeometry(),F=(k,a,s)=>g.setAttribute(k,new THREE.Float32BufferAttribute(a,s));F("position",o.pos,3);F("normal",o.nor,3);F("color",o.col,3);F("aMat",o.mat,4);g.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(o.si,4));F("skinWeight",o.sw,4);g.setIndex(o.idx);g.computeBoundingSphere();return g}
/* ---- Figure : géométrie partagée, squelette propre à chacun ---- */
const FIGS={};// nom -> {bones:[[nom,parent,x,y,z]],geo,rim}
function defFig(name,bones,layersFn,o={}){FIGS[name]={bones,layersFn,o}}
function figGeo(name){const F=FIGS[name];if(!F.geo){const ix={};F.bones.forEach((b,i)=>ix[b[0]]=i);F.ix=ix;F.geo=sculpt(F.layersFn(k=>{if(!(k in ix))throw new Error("os inconnu "+k);return ix[k]}))}return F}
function fig(name){const F=figGeo(name),mat=figMat(F.o.rim),m=new THREE.SkinnedMesh(F.geo,mat),B={},list=F.bones.map(([n,p,x,y,z])=>{const b=new THREE.Bone();b.userData.r=[x,y,z];const q=p?B[p].userData.r:[0,0,0];b.position.set(x-q[0],y-q[1],z-q[2]);b.userData.p0=b.position.clone();if(p)B[p].add(b);B[n]=b;return b});
 const g=new THREE.Group();g.add(m);m.add(list[0]);m.updateMatrixWorld(true);m.bind(new THREE.Skeleton(list));m.frustumCulled=false;m.castShadow=m.receiveShadow=true;m.customDepthMaterial=undefined;
 g.userData={B,mat,u:mat.userData.u,mesh:m,kind:name};return g}
