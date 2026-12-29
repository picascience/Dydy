/* ============ RENDU : brume, matières cuites sur la carte graphique, post-traitement, particules ============ */
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,ease=(k,dt)=>1-Math.exp(-k*dt),TAU=Math.PI*2;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const lin=c=>new THREE.Color(c).convertSRGBToLinear();
function rnd(seed){return()=>(seed=(seed*16807)%2147483647)/2147483647}
const rand=rnd(4242),between=(a,b)=>a+rand()*(b-a),hz=(a,b)=>a+Math.random()*(b-a);
// valeurs partagées par toutes les matières (objets simples : three.js les garde par référence)
const GU={sun:{x:0,y:1,z:0},fogB:{x:1,y:.5,z:.3},env:{x:0,y:0,z:0,w:.008},rune:{x:1,y:.7,z:.25},hero:{x:0,y:0,z:0,w:0},shR:{x:1,y:0,z:0},shU:{x:0,y:1,z:0},shW:{x:32,y:98}};
{const C=THREE.ShaderChunk;
 C.fog_pars_vertex="#ifdef USE_FOG\n varying vec3 vFogR;\n#endif";
 C.fog_vertex="#ifdef USE_FOG\n vFogR=transpose(mat3(viewMatrix))*mvPosition.xyz;\n#endif";
 C.fog_pars_fragment="uniform vec4 gEnv;uniform vec3 gSun;uniform vec3 gFogB;\n#ifdef USE_FOG\n uniform vec3 fogColor;varying vec3 vFogR;\n#endif";
 // brouillard exponentiel selon la hauteur : intégrale exacte de la densité le long du regard, nappe basse qui dérive
 C.fog_fragment=`#ifdef USE_FOG
 {float fd=length(vFogR);vec3 fr=vFogR/fd,fw=cameraPosition+vFogR;const float fk=.17;float fy=clamp(fk*vFogR.y,-3.,8.);
  float fi=abs(fy)<.01?1.-fy*.5:(1.-exp(-fy))/fy,fn=.72+.56*(.5+.5*sin(fw.x*.13+gEnv.x*.22+1.7*sin(fw.z*.16-gEnv.x*.17)));
  float fa=1.-exp(-fd*gEnv.w*(.5+2.1*fn*exp(-fk*max(cameraPosition.y,-2.))*fi)),fs=max(dot(fr,gSun),0.);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,gFogB,min(1.,pow(fs,9.)*.75+fs*fs*.3)),fa);}
#endif`;
 for(const k of["standard","physical","basic","lambert","phong","points","sprite"]){const u=THREE.ShaderLib[k].uniforms;u.gEnv={value:GU.env};u.gSun={value:GU.sun};u.gFogB={value:GU.fogB};u.gRune={value:GU.rune};u.gHero={value:GU.hero};u.gShR={value:GU.shR};u.gShU={value:GU.shU};u.gShW={value:GU.shW}}
 // PBR : la rugosité grandit là où les normales varient trop pour un pixel (fini les reflets qui scintillent)
 const swap=(k,a,b)=>{if(!C[k].includes(a))throw new Error("three "+k);C[k]=C[k].replace(a,b)};
 swap("lights_physical_fragment","material.specularRoughness += geometryRoughness;","{vec3 dn=dFdx(normal),dm=dFdy(normal);float a2=pow2(pow2(material.specularRoughness))+min(.5*(dot(dn,dn)+dot(dm,dm)),.18);material.specularRoughness=sqrt(sqrt(min(a2,1.)));}");
 // le soleil a deux cartes d'ombres : seule la première éclaire, sunShadow() choisit la carte
 swap("lights_fragment_begin","#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )","#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )\n\tvec3 shN=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));shN=inverseTransformDirection(dot(shN,vViewPosition)<0.?-shN:shN,viewMatrix);");
 C.lights_fragment_begin=C.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \][^?]*?vDirectionalShadowCoord\[ i \] \) : 1\.0;\s*#endif\s*RE_Direct\( directLight, geometry, material, reflectedLight \);/,m=>"sunShadow(shN) : 1.0;\n\t\t#endif\n\t\t#if UNROLLED_LOOP_INDEX < 1\n\t\tRE_Direct( directLight, geometry, material, reflectedLight );\n\t\t#endif");
 if(!C.lights_fragment_begin.includes("sunShadow"))throw new Error("three ombres")}
/* ---- Ombres du soleil : deux cascades, pénombre qui s'élargit avec la distance à l'objet (PCSS) ---- */
function shadowChunk(q){const C=THREE.ShaderChunk,n=q.shS,soft=q.pcss;C.shadowmap_pars_fragment+=`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
 uniform vec3 gShR,gShU;uniform vec2 gShW;
 vec2 shDisc(float i,float n,float a){float r=sqrt((i+.5)/n);a+=i*2.39996323;return vec2(cos(a),sin(a))*r;}
 float shCasc(sampler2D m,vec3 c,float w,vec2 g,float px,float ph){float r=px;
  ${soft?`float b=0.,bn=0.;for(int i=0;i<8;i++){vec2 o=shDisc(float(i),8.,ph)*.26;float d=unpackRGBAToDepth(texture2D(m,c.xy+o/w));if(d<c.z+dot(o,g)-.00006){b+=d;bn+=1.;}}
  if(bn<.5)return 1.;r=clamp((c.z-b/bn)*229.*.022,px,.26);`:""}
  float s=0.;for(int i=0;i<${n};i++){vec2 o=shDisc(float(i),${n}.,ph)*r;s+=step(c.z+dot(o,g),unpackRGBAToDepth(texture2D(m,c.xy+o/w)));}return s/${n}.;}
 float sunShadow(vec3 n){float nl=max(dot(n,gSun),.12);vec2 g=clamp(vec2(dot(n,gShR),dot(n,gShU))/nl,-6.,6.)/229.;
  float ph=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  vec3 a=vDirectionalShadowCoord[0].xyz,b=vDirectionalShadowCoord[1].xyz;a.z+=directionalLightShadows[0].shadowBias;b.z+=directionalLightShadows[1].shadowBias;
  vec2 e=abs(a.xy-.5),f=abs(b.xy-.5);float k=smoothstep(.41,.485,max(e.x,e.y)),s=1.;if(a.z>1.)k=1.;
  if(k<1.)s=shCasc(directionalShadowMap[0],a,gShW.x,g,gShW.x/directionalLightShadows[0].shadowMapSize.x*1.5,ph);
  if(k>0.){float t=max(f.x,f.y)>.499||b.z>1.?1.:shCasc(directionalShadowMap[1],b,gShW.y,g,gShW.y/directionalLightShadows[1].shadowMapSize.x*1.5,ph);s=mix(s,t,k);}
  return s;}
#endif`}

const NOISE=`
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec2 h22(vec2 p){float n=h21(p);return vec2(n,h21(p+n+7.7));}
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float vn3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
`;
/* ---- Cuisson de textures ---- */
const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1),quadScene=new THREE.Scene(),quadGeo=new THREE.BufferGeometry();
quadGeo.setAttribute("position",new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));quadGeo.setAttribute("uv",new THREE.Float32BufferAttribute([0,0,2,0,0,2],2));
const quad=new THREE.Mesh(quadGeo,null);quad.frustumCulled=false;quadScene.add(quad);
const fsMat=(frag,uniforms={},defs={})=>new THREE.ShaderMaterial({uniforms,defines:defs,vertexShader:"varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",fragmentShader:"varying vec2 vUv;\n"+frag,depthTest:false,depthWrite:false,toneMapped:false});
function fsPass(r,m,target){quad.material=m;r.setRenderTarget(target||null);r.render(quadScene,quadCam)}
const TILE=`
float tn(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(mod(i,per)),h21(mod(i+vec2(1,0),per)),f.x),mix(h21(mod(i+vec2(0,1),per)),h21(mod(i+vec2(1,1),per)),f.x),f.y);}
float tf(vec2 u,float per){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*tn(u*per,per);per*=2.;a*=.52;}return s;}
vec3 tv(vec2 u,float per){vec2 p=u*per,i=floor(p),f=fract(p);float a=9.,b=9.;vec2 id=vec2(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,per),o=h22(c);float d=length(g+o-f);if(d<a){b=a;a=d;id=c;}else if(d<b)b=d;}return vec3(a,b-a,h21(id+3.));}
`;
// chaque recette écrit : c = couleur, h = relief, r = rugosité
const RECIPES={
 dalles:`vec2 w=vec2(tf(u,6.),tf(u+.37,6.))-.5;vec2 p=u*4.+w*.06,i=floor(p),f=fract(p);i=mod(i,4.);float k=h21(i+1.7);vec2 q=f,id=i;float ax=1.,ay=1.;
  if(k<.33){float s=.35+.3*h21(i+4.);if(f.x<s){q.x=f.x/s;ax=s;}else{q.x=(f.x-s)/(1.-s);ax=1.-s;id+=11.;}}else if(k<.62){float s=.35+.3*h21(i+5.);if(f.y<s){q.y=f.y/s;ay=s;}else{q.y=(f.y-s)/(1.-s);ay=1.-s;id+=23.;}}
  vec2 e=min(q,1.-q)*vec2(ax,ay);float n=tf(u+.11,24.),n2=tf(u,8.);float d=min(e.x,e.y)-.012-.03*max(0.,n-.55);float j=smoothstep(0.,.035,d);float t=h21(id+9.);
  vec3 cr=tv(u+w*.05,5.);float ck=smoothstep(.0,.02,cr.y+.05*step(.45,cr.z)+.02*(n-.5));
  h=j*(.62+.22*t+.18*(n-.5)+.1*(q.x-.5)*(t-.5)+.12*(n2-.5))*mix(.6,1.,ck);
  c=mix(vec3(.36,.34,.37),vec3(.62,.58,.56),t*.7+n*.4)*(.72+.5*n2);c=mix(c,vec3(.5,.44,.38),smoothstep(.6,.8,tf(u+.6,5.))*.5);c*=mix(.32,1.,j)*mix(.5,1.,ck);r=.62+.3*n-.22*t*j+.2*(1.-j);`,
 briques:`vec2 p=vec2(u.x*5.,u.y*10.);float row=floor(p.y);p.x+=mod(row,2.)*.5+.13*h21(vec2(mod(row,10.),2.));vec2 i=vec2(mod(floor(p.x),5.),mod(row,10.)),f=fract(p);float n=tf(u,24.),n2=tf(u+.2,7.);
  vec2 e=min(f,1.-f)*vec2(1.,.5);float d=min(e.x,e.y)-.012-.05*max(0.,n-.5);float j=smoothstep(0.,.045,d),t=h21(i+2.);h=j*(.6+.3*t+.3*(n-.5));
  c=mix(vec3(.40,.37,.40),vec3(.66,.60,.56),t*.6+n*.45)*(.7+.55*n2)*mix(.34,1.,j);r=.8+.2*n-.15*t;`,
 laiton:`float n=tf(u,8.),g=tf(u+.4,48.),s=tn(vec2(u.x*6.,u.y*220.),440.);float pat=smoothstep(.52,.74,n+.18*(g-.5));vec3 dn=tv(u,14.);float dent=smoothstep(.25,.0,dn.x)*step(.7,dn.z);
  h=.6+.06*(s-.5)+.16*(g-.5)*pat-.12*dent;c=mix(vec3(.86,.63,.30),vec3(.60,.40,.18),n);c=mix(c,vec3(.24,.42,.36),pat*.6);r=.24+.18*s+.4*pat+.12*n;`,
 fer:`float n=tf(u,7.),g=tf(u+.4,40.);vec2 p=u*4.,f=fract(p);float e=min(min(f.x,1.-f.x),min(f.y,1.-f.y));float j=smoothstep(.012,.03,e);vec2 rv=abs(f-.5)-.43;float riv=smoothstep(.026,.014,length(rv));
  h=j*.6+riv*.3+.1*(g-.5);c=mix(vec3(.20,.20,.25),vec3(.34,.33,.38),n+.2*g)*mix(.4,1.,j);c=mix(c,vec3(.34,.18,.10),smoothstep(.56,.75,tf(u+.7,9.))*.7);r=.42+.35*n;`,
 pierre:`float n=tf(u,6.),g=tf(u+.4,40.);vec3 v=tv(u+vec2(n,tf(u+.3,6.))*.12,4.);vec3 p=tv(u,26.);float pit=smoothstep(.3,.05,p.x)*step(.72,p.z);float ck=smoothstep(0.,.012,v.y+.06*step(.5,v.z));h=.62+.22*(n-.5)+.12*(g-.5)-.35*pit-.25*(1.-ck);c=mix(vec3(.50,.46,.47),vec3(.80,.74,.69),n*.7+g*.35)*mix(.6,1.,ck)*(1.-.4*pit);r=.72+.25*g;`,
 roche:`float a=tf(u,5.),b=abs(tf(u+.3,9.)-.5)*2.,g=tf(u+.6,36.);vec3 v=tv(u+vec2(a,b)*.05,7.);float st=.5+.5*sin((u.y*8.+a*1.6)*6.2832);h=.35*a+.35*b+.16*g+.25*smoothstep(0.,.12,v.y)+.08*st;
  c=mix(vec3(.30,.27,.31),vec3(.58,.52,.50),h*.9)*(.75+.4*g);r=.86+.1*g;`};
const TEX={};
function bakeAll(r,size){for(const k in RECIPES){const rt=(srgb)=>{const t=new THREE.WebGLRenderTarget(size,size,{generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,depthBuffer:false});t.texture.anisotropy=8;if(srgb)t.texture.encoding=THREE.sRGBEncoding;return t};
  const head=NOISE+TILE+"void rec(vec2 u,out vec3 c,out float h,out float r){"+RECIPES[k]+"}\n",A=rt(1),N=rt(0);
  fsPass(r,fsMat(head+"void main(){vec3 c;float h,r;rec(vUv,c,h,r);gl_FragColor=vec4(sqrt(clamp(c*c,0.,1.)),h);}"),A);
  fsPass(r,fsMat(head+`void main(){vec3 c;float h,r,a,b,z;rec(vUv,c,h,r);float e=1./${size}.;rec(vUv+vec2(e,0),c,a,z);rec(vUv+vec2(0,e),c,b,z);vec2 n=clamp(vec2(h-a,h-b)*${(size/170).toFixed(3)},-1.,1.);gl_FragColor=vec4(n*.5+.5,clamp(r,0.,1.),h);}`),N);
  TEX[k]={a:A.texture,n:N.texture}}r.setRenderTarget(null)}
/* ---- Matière du monde : projection triplanaire, mousse, givre, braises, runes ---- */
function worldMat(tex,o={}){const m=new THREE.MeshStandardMaterial({color:o.color||0xffffff,roughness:1,metalness:o.metal||0,envMapIntensity:o.envI===undefined?1:o.envI,vertexColors:!!o.vc});
 const d=[o.floor&&"FLOOR",o.local&&"LOCAL",o.metal&&"METAL",o.moss!==0&&"MOSS",o.glow&&"GLOWUP",QUAL.detail&&"DETAIL"].filter(Boolean);
 m.onBeforeCompile=s=>{s.uniforms.tA={value:TEX[tex].a};s.uniforms.tN={value:TEX[tex].n};s.uniforms.tG={value:TEX.roche.n};s.uniforms.tS={value:o.scale||.25};s.uniforms.nK={value:o.nk||1};
  s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vW;varying vec3 vT;varying vec3 vWN;varying vec3 vTN;").replace("#include <project_vertex>",`#include <project_vertex>
   {vec4 wp=vec4(transformed,1.);vec3 wn=objectNormal;vT=wp.xyz;vTN=wn;
   #ifdef USE_INSTANCING
    wp=instanceMatrix*wp;wn=mat3(instanceMatrix)*wn;vT=wp.xyz;vTN=wn;
   #endif
   vW=(modelMatrix*wp).xyz;vWN=mat3(modelMatrix)*wn;}`);
  s.fragmentShader=d.map(x=>"#define "+x+"\n").join("")+s.fragmentShader.replace("#include <common>",`#include <common>
   uniform sampler2D tA;uniform sampler2D tN;
   #ifdef DETAIL
   uniform sampler2D tG;
   #endif
   uniform float tS;uniform float nK;uniform vec3 gRune;uniform vec4 gHero;varying vec3 vW;varying vec3 vT;varying vec3 vWN;varying vec3 vTN;vec4 wN;float wCov;float wH;`+NOISE+`
   float ln(float d,float w){float a=fwidth(d);return 1.-smoothstep(w,w+a*1.5,abs(d));}
   float vedge(vec2 p){vec2 i=floor(p),f=fract(p);float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);float d=length(g+h22(i+g)-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
  `).replace("#include <map_fragment>",`
   #ifdef LOCAL
    vec3 tp=vT*tS,gn=normalize(vTN);
   #else
    vec3 tp=vW*tS,gn=normalize(vWN);
   #endif
   vec3 wn=normalize(vWN);vec3 tw=pow(abs(gn),vec3(6.));tw/=tw.x+tw.y+tw.z;
   #ifdef DETAIL
    float dK=smoothstep(11.,2.,length(vViewPosition)); // grain fin de près
   #endif
   #ifdef FLOOR
    vec4 al=texture2D(tA,tp.xz);wN=texture2D(tN,tp.xz);vec2 nn=(wN.xy*2.-1.)*nK;
    #ifdef DETAIL
     vec4 dt=texture2D(tG,tp.xz*3.7+.37);nn+=(dt.xy*2.-1.)*.4*dK;wN.z=clamp(wN.z+(dt.w-.5)*.35*dK,0.,1.);
    #endif
    vec3 pn=normalize(vec3(nn.x,1.,nn.y));
   #else
    vec4 al=texture2D(tA,tp.zy)*tw.x+texture2D(tA,tp.xz)*tw.y+texture2D(tA,tp.xy)*tw.z;
    vec4 nx=texture2D(tN,tp.zy),ny=texture2D(tN,tp.xz),nz=texture2D(tN,tp.xy);wN=nx*tw.x+ny*tw.y+nz*tw.z;
    #ifdef DETAIL
     vec3 dq=tp*3.7+.37;vec4 dx=texture2D(tG,dq.zy),dy=texture2D(tG,dq.xz),dz=texture2D(tG,dq.xy);float dg=dK*.4;
     #ifdef METAL
     dg*=.3;
     #endif
     nx.xy+=(dx.xy-.5)*dg;ny.xy+=(dy.xy-.5)*dg;nz.xy+=(dz.xy-.5)*dg;wN.z=clamp(wN.z+(dx.w*tw.x+dy.w*tw.y+dz.w*tw.z-.5)*.7*dg,0.,1.);
    #endif
    vec3 pn=normalize(wn+(vec3(0.,nx.y*2.-1.,nx.x*2.-1.)*tw.x+vec3(ny.x*2.-1.,0.,ny.y*2.-1.)*tw.y+vec3(nz.xy*2.-1.,0.)*tw.z)*nK);
   #endif
   wN.xyz=vec3(wN.z,0.,0.);wH=wN.w;
   diffuseColor.rgb*=al.rgb*al.rgb;
   float mac=fbm(vW.xz*.12+vW.y*.09),mic=vn3(vW*2.3);
   #ifndef METAL
    diffuseColor.rgb*=.62+.8*mac;diffuseColor.rgb*=mix(.55,1.,smoothstep(-.1,1.3,vW.y+mac*.5+(wn.y>.7?2.:0.)));
   #endif
   wCov=0.;vec3 wEm=vec3(0.);float up=smoothstep(.35,.85,pn.y);
   #ifdef MOSS
    float ms=(1.-gEnv.y)*(1.-gEnv.z)*smoothstep(.50,.66,mac+.22*(mic-.5)+.1*up)*(.35+.65*up);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.035,.06,.02),vec3(.10,.14,.035),mic),ms*.8*smoothstep(.9,.3,wH));wN.x=mix(wN.x,.95,ms);
    float sn=gEnv.z*smoothstep(.30,.62,mac*.7+.5*up+.25*(mic-.5)-.35*(1.-up));
    diffuseColor.rgb=mix(diffuseColor.rgb*mix(vec3(1.),vec3(.62,.80,1.05),gEnv.z),vec3(.72,.82,.95),sn*.92);wN.x=mix(wN.x,.55,sn);pn=normalize(mix(pn,wn,sn*.7));
    diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.34,.33),gEnv.y);
   #endif
   #ifdef FLOOR
    float R=length(vW.xz),A=atan(vW.z,vW.x);
    // flaques
    float pud=(1.-gEnv.y)*smoothstep(.60,.70,fbm(vW.xz*.16+9.))*(1.-sn);wN.x=mix(wN.x,.06,pud*smoothstep(.95,.5,wH));diffuseColor.rgb*=1.-.45*pud;pn=normalize(mix(pn,vec3(0.,1.,0.),pud*.85));
    // cadran runique : cercles, graduations, dents d'engrenage, étoile
    float t=gEnv.x,g=0.;
    g+=ln(R-14.,.05)+ln(R-13.6,.02)+ln(R-9.2,.045)+ln(R-8.1,.02)+ln(R-3.2,.04)+ln(R-2.9,.015);
    float s60=A/6.28318*60.;float f60=abs(fract(s60)-.5)*6.28318/60.*R;float maj=step(mod(floor(s60)+.1,5.),.5);
    g+=(1.-smoothstep(.03+.05*maj,.05+.06*maj,abs(f60)))*step(12.9-maj*.6,R)*step(R,13.6);
    float th=A/6.28318*24.+t*.01*24.,tf2=abs(fract(th)-.5);float gr=10.4+.55*smoothstep(.17,.22,tf2);g+=ln(R-gr,.03);
    float s12=A/6.28318*12.-t*.03,c12=(fract(s12)-.5)*6.28318/12.*8.65,id=floor(s12);vec2 q=vec2(c12,R-8.65);
    float gl=0.;for(int i=0;i<4;i++){float fi=float(i);vec2 a=(h22(vec2(mod(id,12.),fi))-.5)*vec2(.55,.8),b=(h22(vec2(mod(id,12.),fi+7.))-.5)*vec2(.55,.8);vec2 pa=q-a,ba=b-a;float hh=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);gl=max(gl,ln(length(pa-ba*hh),.025));}g+=gl;
    float st=9.;for(int i=0;i<7;i++){float a0=float(i)*.8976-t*.05;vec2 n=vec2(cos(a0),sin(a0));st=min(st,abs(dot(vW.xz,n)-3.2*1.001)+step(8.1,R)*9.);}g+=ln(st,.025)*step(3.2,R);
    float sp=9.;for(int i=0;i<8;i++){float a0=float(i)*.785398+.392699;vec2 n=vec2(cos(a0),sin(a0));float al2=dot(vW.xz,n),pe=abs(dot(vW.xz,vec2(-n.y,n.x)));if(al2>14.&&al2<30.)sp=min(sp,abs(pe-.35-.25*step(20.,al2)*step(al2,23.)));}g+=ln(sp,.03);
    float pulse=.55+.45*sin(R*.9-t*1.6);float wear=smoothstep(.25,.6,wH)*(.45+.55*smoothstep(.35,.6,mic+mac*.4));
    wEm+=gRune*clamp(g,0.,1.)*wear*(.5+1.5*pulse*pulse);
    // onde du héros (ultime, vague)
    wEm+=gRune*exp(-abs(R-gHero.x)*1.4)*gHero.w*(.4+wH);
    // fissures de lave
    if(gEnv.y>.01){vec2 lp=vW.xz*.23+.35*vec2(fbm(vW.xz*.5),fbm(vW.xz*.5+7.));float ve=vedge(lp),zone=smoothstep(.44,.68,fbm(vW.xz*.09+3.)+.1*gEnv.y);float fl=.6+.4*sin(t*1.3+mac*20.);
     float cr=smoothstep(.075,.0,ve)*zone,ha=smoothstep(.33,.0,ve)*zone;wEm+=gEnv.y*(vec3(2.6,.55,.07)*cr*fl*1.05+vec3(.65,.07,.01)*ha*ha*.45);diffuseColor.rgb*=1.-.75*ha*gEnv.y;}
   #else
    #ifdef MOSS
     wEm+=gEnv.y*vec3(1.4,.22,.03)*smoothstep(1.4,-.2,vW.y+mic*.8)*smoothstep(.55,.2,wH)*.55*step(-1.5,vW.y);
    #endif
   #endif
  `).replace("#include <roughnessmap_fragment>","float roughnessFactor=clamp(wN.x,.05,1.);").replace("#include <normal_fragment_maps>","normal=normalize((viewMatrix*vec4(pn,0.)).xyz);").replace("#include <emissivemap_fragment>","totalEmissiveRadiance+=wEm;")
  .replace("#include <aomap_fragment>","{float ao=mix(.45,1.,smoothstep(.1,.6,wH));reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=computeSpecularOcclusion(saturate(dot(normal,geometry.viewDir)),ao,material.specularRoughness)*saturate(1.+1.4*dot(reflect(-geometry.viewDir,normal),geometryNormal));}")
  .replace("#include <metalnessmap_fragment>","float metalnessFactor=metalness*mix(1.,.3,smoothstep(.55,.85,wN.x));")}; // la patine n'est plus du métal nu
 m.customProgramCacheKey=()=>"w"+d.join();return m}
/* ---- Matière des créatures sculptées ---- */
function figMat(rim=0x9fb4ff){const u={uFlash:{value:0},uDis:{value:0},uRim:{value:lin(rim)},uTint:{value:new THREE.Color(0,0,0)},uPow:{value:1}};
 const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,side:THREE.DoubleSide,envMapIntensity:1.1});m.skinning=true;m.userData.u=u;
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,u);
  s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nattribute vec4 aMat;varying vec4 vM;varying vec3 vO;").replace("#include <begin_vertex>","#include <begin_vertex>\nvM=aMat;vO=position;");
  s.fragmentShader=s.fragmentShader.replace("#include <common>","#include <common>\nvarying vec4 vM;varying vec3 vO;uniform float uFlash;uniform float uDis;uniform float uPow;uniform vec3 uRim;uniform vec3 uTint;float fN;"+NOISE)
  .replace("#include <map_fragment>",`fN=vn3(vO*90.)*.5+vn3(vO*38.)*.5;float dE=0.;if(uDis>0.){float dn=vn3(vO*9.)*.7+vn3(vO*26.)*.3;if(dn<uDis)discard;dE=smoothstep(uDis+.09,uDis,dn);}diffuseColor.rgb*=.9+.2*fN;`)
  .replace("#include <roughnessmap_fragment>","float roughnessFactor=clamp(vM.x+(fN-.5)*.22,.05,1.);").replace("#include <metalnessmap_fragment>","float metalnessFactor=vM.y;")
  .replace("#include <normal_fragment_maps>",`{float e=.004;float a=vn3((vO+vec3(e,0,0))*70.),b=vn3((vO+vec3(0,e,0))*70.),c=vn3((vO+vec3(0,0,e))*70.),o=vn3(vO*70.);vec3 gg=vec3(a-o,b-o,c-o);normal=normalize(normal-mat3(viewMatrix)*gg*.22*(1.-.6*vM.y));}`)
  .replace("#include <emissivemap_fragment>","totalEmissiveRadiance+=vColor.rgb*vM.z*3.6*uPow;")
  .replace("#include <aomap_fragment>",`{float ao=vM.w;reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=computeSpecularOcclusion(saturate(dot(normal,geometry.viewDir)),ao,material.specularRoughness)*saturate(1.+1.4*dot(reflect(-geometry.viewDir,normal),geometryNormal));reflectedLight.directDiffuse*=mix(.55,1.,ao);
   float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);vec3 wN2=normalize((vec4(normal,0.)*viewMatrix).xyz);totalEmissiveRadiance+=uRim*fr*(.35+.65*saturate(wN2.y*.6+.5))*ao*.75;
   totalEmissiveRadiance+=uTint*(.12+fr);totalEmissiveRadiance+=vec3(1.)*uFlash*(.35+fr*1.6);totalEmissiveRadiance+=vec3(6.,2.,.5)*dE;}`)};
 m.customProgramCacheKey=()=>"fig";return m}

/* ---- Particules : tout le mouvement est calculé par la carte graphique ---- */
let FX=null;
function makeParticles(n){const g=new THREE.InstancedBufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));g.setIndex([0,1,2,0,2,3]);
 const at=(k,s)=>{const a=new THREE.InstancedBufferAttribute(new Float32Array(n*s),s);a.setUsage(THREE.DynamicDrawUsage);g.setAttribute(k,a);return a};
 const P0=at("aP",4),V0=at("aV",4),C0=at("aC",4),S0=at("aS",4);for(let i=0;i<n;i++)P0.array[i*4+3]=-99;g.instanceCount=n;
 const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{t:{value:0},amb:{value:new THREE.Color(.3,.3,.4)}},blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,blendEquation:THREE.AddEquation,
  // aP : départ + naissance · aV : vitesse + durée · aC : couleur + genre · aS : taille, croissance, gravité, frein
  vertexShader:`attribute vec4 aP,aV,aC,aS;uniform float t;varying vec2 q;varying vec4 c;varying vec2 k;varying float gy;
  void main(){float a=(t-aP.w)/aV.w;if(a<0.||a>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}float s=a*aV.w,dr=aS.w;float tr=dr>0.?(1.-exp(-dr*s))/dr:s;
   vec3 p=aP.xyz+aV.xyz*tr;p.y-=aS.z*s*s*.5;vec3 v=aV.xyz*exp(-dr*s)-vec3(0.,aS.z*s,0.);
   if(aS.z>0.&&p.y<.04){p.y=.04;v.y*=-.2;}if(aC.w>1.5&&aC.w<3.5){p.x+=sin(s*2.+aP.w*37.)*.2*a;p.z+=cos(s*2.3+aP.w*51.)*.2*a;}
   vec4 mv=viewMatrix*vec4(p,1.);float z=aS.x*(1.+aS.y*a);vec2 o=position.xy;
   if(aC.w<.5){vec3 vv=mat3(viewMatrix)*v;vec2 d=vv.xy;float l=length(d);d=l>.001?d/l:vec2(0.,1.);z*=1.-a;float st=1.+min(9.,l*.55);mv.xy+=(d*o.y*st+vec2(-d.y,d.x)*o.x)*z;}
   else{float r=fract(aP.w*71.3+aP.x*3.1)*6.28+(aC.w>1.5?s*.5:0.);mv.xy+=mat2(cos(r),sin(r),-sin(r),cos(r))*o*z;}
   q=o;c=aC;k=vec2(a,fract(aP.w*913.7+aP.z));gy=p.y;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:NOISE+`uniform vec3 amb;varying vec2 q;varying vec4 c;varying vec2 k;varying float gy;
  void main(){float r=length(q),a=k.x;vec3 o=vec3(0.);float al=0.;
   if(c.w<.5){float f=smoothstep(1.,.0,r);o=c.rgb*f*f*3.;}                                   // étincelle
   else if(c.w<1.5){float f=exp(-r*r*4.5)-.011;o=c.rgb*max(f,0.)*(1.-a)*(1.-a)*1.6;}          // halo
   else if(c.w<2.5){float n=vn(q*2.2+k.y*40.+vec2(0.,-a*2.))*.65+vn(q*5.+k.y*9.-vec2(0.,a*3.))*.35;float f=smoothstep(1.,.15,r+(n-.5)*.9);f*=smoothstep(a*1.1-.1,a*1.1+.25,n+.12);  // flamme
     vec3 h=mix(c.rgb,vec3(1.,.92,.7)*max(c.r,max(c.g,c.b)),smoothstep(.5,1.,f)*(1.-a));o=h*f*2.*(1.-a*.6);al=f*.25;}
   else if(c.w<3.5){float n=fbm(q*1.6+k.y*30.);float f=smoothstep(1.,.1,r+(n-.5)*1.1)*(1.-a)*smoothstep(0.,.12,a)*smoothstep(-.1,.5,gy);al=f*.5;o=(c.rgb*(amb+.25*max(0.,q.y+.4)))*al*(.6+n);}  // fumée
   else {float f=smoothstep(.12,.0,abs(r-.8))*(1.-a);o=c.rgb*f*2.;}                          // anneau
   gl_FragColor=vec4(o,al);}`});
 const mesh=new THREE.Mesh(g,m);mesh.frustumCulled=false;mesh.renderOrder=20;let i=0,lo=1e9,hi=-1;
 FX={mesh,m,n,emit(x,y,z,vx,vy,vz,life,r,gg,b,kind,size,grow=0,grav=0,drag=0){const j=i*4;P0.array[j]=x;P0.array[j+1]=y;P0.array[j+2]=z;P0.array[j+3]=m.uniforms.t.value;V0.array[j]=vx;V0.array[j+1]=vy;V0.array[j+2]=vz;V0.array[j+3]=life;
   C0.array[j]=r;C0.array[j+1]=gg;C0.array[j+2]=b;C0.array[j+3]=kind;S0.array[j]=size;S0.array[j+1]=grow;S0.array[j+2]=grav;S0.array[j+3]=drag;lo=Math.min(lo,i);hi=Math.max(hi,i);i=(i+1)%n;if(i===0){}},
  flush(){if(hi<0)return;for(const a of[P0,V0,C0,S0]){a.updateRange.offset=lo*4;a.updateRange.count=(hi-lo+1)*4;a.needsUpdate=true}lo=1e9;hi=-1},
  clear(){for(let i=0;i<n;i++)P0.array[i*4+3]=-99;lo=0;hi=n-1}};return mesh}

/* ---- Chaîne d'images : occultation, halo, rayons, étalonnage ---- */
class Post{
 constructor(r,q){this.r=r;this.q=q;const col=k=>({value:k});
  this.ao=fsMat(`uniform sampler2D tD;uniform mat4 iP;uniform mat4 mP;uniform vec2 px;
   vec3 vp(vec2 u){vec4 c=iP*vec4(vec3(u,texture2D(tD,u).r)*2.-1.,1.);return c.xyz/c.w;}
   void main(){vec3 p=vp(vUv);if(-p.z>70.){gl_FragColor=vec4(1.);return;}
    vec3 l=p-vp(vUv-vec2(px.x,0)),r=vp(vUv+vec2(px.x,0))-p,d=p-vp(vUv-vec2(0,px.y)),u=vp(vUv+vec2(0,px.y))-p;
    vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
    // GTAO : pour chaque tranche, on cherche l'horizon de chaque côté puis on intègre l'arc de ciel visible
    vec3 v=normalize(-p);if(dot(n,v)<0.)n=-n;float rad=min(1.7,.25-p.z*.2),sr=min(.16,rad*mP[1][1]*.5/-p.z),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),j2=fract(j*7.31+.37),vis=0.;
    for(int s=0;s<SL;s++){float a=(float(s)+j)*3.14159265/float(SL);vec3 d3=vec3(cos(a),sin(a),0.),od=d3-dot(d3,v)*v,ax=normalize(cross(od,v)),pn=n-ax*dot(n,ax);float ln=length(pn)+1e-5,cn=clamp(dot(pn,v)/ln,-1.,1.),na=sign(dot(od,pn))*acos(cn);vec2 hc=vec2(-1.);
     for(int i=0;i<ST;i++){float t=(float(i)+.3+.7*j2)/float(ST);vec2 o=vec2(d3.x*px.x/px.y,d3.y)*(sr*t*t+px.y*2.);
      vec3 e=vp(vUv-o)-p,f=vp(vUv+o)-p;float le=dot(e,e),lf=dot(f,f);
      hc=max(hc,mix(vec2(-1.),vec2(dot(e,v)*inversesqrt(le+1e-6),dot(f,v)*inversesqrt(lf+1e-6))-.02,clamp(1.25-1.25*vec2(le,lf)/(rad*rad),0.,1.)));}
     vec2 h=vec2(-acos(clamp(hc.x,-1.,1.)),acos(clamp(hc.y,-1.,1.)));h=na+clamp(h-na,-1.5707963,1.5707963);
     vis+=ln*.25*dot(-cos(2.*h-na)+cn+2.*h*sin(na),vec2(1.));}
    gl_FragColor=vec4(mix(1.,pow(clamp(vis/float(SL),0.,1.),1.6),smoothstep(70.,40.,-p.z)),0.,0.,1.);}`,{tD:col(null),iP:col(new THREE.Matrix4()),mP:col(new THREE.Matrix4()),px:col(new THREE.Vector2())},{SL:q.ao>1?3:q.ao===1?2:1,ST:q.ao>=1?5:4});
  this.blur=fsMat(`uniform sampler2D tA;uniform sampler2D tD;uniform vec2 d;uniform vec2 nf;float z(vec2 u){float k=texture2D(tD,u).r;return nf.x*nf.y/(nf.y-k*(nf.y-nf.x));}
   void main(){float c=z(vUv),s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 u=vUv+d*float(i);float k=exp(-float(i*i)*.12)*max(0.,1.-abs(z(u)-c)/(.05*c+.05));s+=texture2D(tA,u).r*k;w+=k;}gl_FragColor=vec4(s/max(w,.001),0.,0.,1.);}`,{tA:col(null),tD:col(null),d:col(new THREE.Vector2()),nf:col(new THREE.Vector2())});
  this.down=fsMat(`uniform sampler2D tA;uniform vec2 px;uniform float th;vec3 s(vec2 o){vec3 c=min(texture2D(tA,vUv+o*px).rgb,vec3(30.));return c;}
   vec3 k(vec3 c){return c/(1.+max(c.r,max(c.g,c.b))*th);}
   void main(){vec3 c=k(s(vec2(0)))*4.+(k(s(vec2(-1,-1)))+k(s(vec2(1,-1)))+k(s(vec2(-1,1)))+k(s(vec2(1,1))))*2.+k(s(vec2(-2,0)))+k(s(vec2(2,0)))+k(s(vec2(0,-2)))+k(s(vec2(0,2)));c/=16.;
    if(th>0.){float l=max(c.r,max(c.g,c.b));c*=.06+.94*smoothstep(.9,2.6,l);}gl_FragColor=vec4(c,1.);}`,{tA:col(null),px:col(new THREE.Vector2()),th:col(0)});
  this.up=fsMat(`uniform sampler2D tA;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(tA,vUv).rgb*4.;for(int i=0;i<4;i++){float a=float(i)*1.5708;c+=texture2D(tA,vUv+vec2(cos(a),sin(a))*px).rgb*2.+texture2D(tA,vUv+vec2(cos(a+.785),sin(a+.785))*px*1.4).rgb;}gl_FragColor=vec4(c/16.*k,1.);}`,{tA:col(null),px:col(new THREE.Vector2()),k:col(1)});this.up.blending=THREE.AdditiveBlending;this.up.transparent=true;
  this.rays=fsMat(`uniform sampler2D tA;uniform sampler2D tD;uniform vec2 s;uniform float asp;void main(){vec2 d=(s-vUv)/28.;float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));vec2 u=vUv+d*j;vec3 o=vec3(0.);float w=1.;
   for(int i=0;i<28;i++){vec2 q=clamp(u,0.,1.);float sky=step(.99999,texture2D(tD,q).r);vec2 e=(q-s)*vec2(asp,1.);o+=min(texture2D(tA,q).rgb,vec3(6.))*sky*exp(-dot(e,e)*7.)*w;w*=.962;u+=d;}gl_FragColor=vec4(o/28.,1.);}`,{tA:col(null),tD:col(null),s:col(new THREE.Vector2()),asp:col(1)});
  this.out=fsMat(NOISE+`uniform sampler2D tA,tO,tB,tR,tL;uniform float key;uniform float t,ray,rad,vig,slow,hurt,expo,sat,ab,bloom,aoK;uniform vec3 lift,gain,hurtC;uniform vec2 res;
   vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081);return clamp(b*x,0.,1.);}
   vec3 tap(vec2 u){vec3 c=texture2D(tA,u).rgb;float l=dot(c,vec3(.3,.6,.1));float o=mix(1.,texture2D(tO,u).r,aoK);vec3 al=c/(1.+c)*.8,m=max(vec3(o),((o*(2.0404*al-.3324)+(-4.7951*al+.6417))*o+(2.7552*al+.6903))*o);return min(c,vec3(60.))*mix(m,vec3(1.),smoothstep(.7,2.5,l));}
   void main(){vec2 c=vUv-.5;float r2=dot(c,c);vec3 h;
    if(rad>.004){h=vec3(0.);float j=h21(gl_FragCoord.xy+t);for(int i=0;i<9;i++){float f=(float(i)+j)/9.;h+=tap(vUv-c*rad*f*smoothstep(.0,.25,r2)*1.5);}h/=9.;}
    else{vec2 a=c*r2*ab;h=vec3(tap(vUv+a).r,tap(vUv).g,tap(vUv-a).b);}
    h+=texture2D(tB,vUv).rgb*bloom;h+=texture2D(tR,vUv).rgb*ray;
    h*=expo*clamp(pow(key/exp(texture2D(tL,vec2(.5)).r),.42),.72,1.5);h=h*gain+lift*(1.-min(1.,dot(h,vec3(.33))));h=max(h,0.);
    float l=dot(h,vec3(.2126,.7152,.0722));h=mix(vec3(l),h,sat*(1.-slow*.5));h=mix(h,l*vec3(.55,.85,1.35),slow*.38);
    h*=1.-vig*smoothstep(.12,.62,r2*1.25);h=mix(h,hurtC,hurt*smoothstep(.08,.5,r2));
    h=aces(h*1.55);h=mix(h*12.92,1.055*pow(max(h,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,h));
    gl_FragColor=vec4(h,dot(h,vec3(.3,.59,.11)));}`,
   {tA:col(null),tO:col(null),tB:col(null),tR:col(null),tL:col(null),key:col(.12),t:col(0),ray:col(0),rad:col(0),vig:col(.55),slow:col(0),hurt:col(0),expo:col(1),sat:col(1.12),ab:col(.009),bloom:col(.16),aoK:col(1),lift:col(new THREE.Color(.0,.0,.004)),gain:col(new THREE.Color(1,1,1)),hurtC:col(new THREE.Color(.5,.01,.02)),res:col(new THREE.Vector2())});
  // luminance moyenne de l'image, suivie en douceur comme le fait l'œil
  this.lum=fsMat(`uniform sampler2D tA,tP;uniform float k;void main(){float s=0.,w=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec2 u=(vec2(x,y)+.5)/8.;vec2 c=u-.5;float q=exp(-dot(c,c)*4.);s+=log(clamp(dot(texture2D(tA,u).rgb,vec3(.2126,.7152,.0722)),.004,8.))*q;w+=q;}s/=w;gl_FragColor=vec4(mix(texture2D(tP,vec2(.5)).r,s,k),0.,0.,1.);}`,{tA:col(null),tP:col(null),k:col(1)});
  const L1=()=>new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:false});this.l0=L1();this.l1=L1();this.snap=true;this.last=0;
  this.fx=fsMat(NOISE+`uniform sampler2D tA;uniform vec2 px;uniform float t;
   void main(){vec4 m=texture2D(tA,vUv);float a=texture2D(tA,vUv+vec2(-1,-1)*px).a,b=texture2D(tA,vUv+vec2(1,-1)*px).a,c=texture2D(tA,vUv+vec2(-1,1)*px).a,d=texture2D(tA,vUv+vec2(1,1)*px).a;
    float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d)));vec3 o=m.rgb;
    if(hi-lo>max(.03,hi*.1)){vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float r=max((a+b+c+d)*.03125,.0078),k=1./(min(abs(g.x),abs(g.y))+r);g=clamp(g*k,-8.,8.)*px;
     vec3 A=.5*(texture2D(tA,vUv+g*(1./3.-.5)).rgb+texture2D(tA,vUv+g*(2./3.-.5)).rgb),B=A*.5+.25*(texture2D(tA,vUv-g*.5).rgb+texture2D(tA,vUv+g*.5).rgb);float l=dot(B,vec3(.3,.59,.11));o=l<lo||l>hi?A:B;}
    else{vec3 s=texture2D(tA,vUv+vec2(px.x,0)).rgb+texture2D(tA,vUv-vec2(px.x,0)).rgb+texture2D(tA,vUv+vec2(0,px.y)).rgb+texture2D(tA,vUv-vec2(0,px.y)).rgb;o=clamp(o+(o*4.-s)*.09,0.,1.);}
    gl_FragColor=vec4(o+(h21(gl_FragCoord.xy+fract(t)*91.)-.5)*.018,1.);}`,{tA:col(null),px:col(new THREE.Vector2()),t:col(0)});
  this.white=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1,THREE.RGBAFormat);this.black=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1,THREE.RGBAFormat);this.white.needsUpdate=this.black.needsUpdate=true}
 size(w,h){if(this.w===w&&this.h===h)return;this.w=w;this.h=h;this.free();const H=THREE.HalfFloatType,opt={type:H,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter};
  const M=this.q.msaa?THREE.WebGLMultisampleRenderTarget:THREE.WebGLRenderTarget;this.main=new M(w,h,{...opt,stencilBuffer:false});if(this.q.msaa)this.main.samples=4;this.main.depthTexture=new THREE.DepthTexture(w,h,THREE.UnsignedIntType);
  const rt=(d,o={})=>new THREE.WebGLRenderTarget(Math.max(2,w/d|0),Math.max(2,h/d|0),{...opt,depthBuffer:false,...o});this.a1=rt(2,{type:THREE.UnsignedByteType});this.a2=rt(2,{type:THREE.UnsignedByteType});this.ry=rt(4);this.b=[2,4,8,16,32,64].map(d=>rt(d));this.ldr=rt(1,{type:THREE.UnsignedByteType});this.all=[this.ldr,this.main,this.a1,this.a2,this.ry,...this.b]}
 free(){(this.all||[]).forEach(t=>{t.depthTexture&&t.depthTexture.dispose();t.dispose()})}
 render(scene,cam,sun){const r=this.r,q=this.q;r.setRenderTarget(this.main);r.render(scene,cam);const D=this.main.depthTexture,A=this.main.texture,U=m=>m.uniforms,o=U(this.out);
  if(q.ao){const u=U(this.ao);u.tD.value=D;u.iP.value.copy(cam.projectionMatrixInverse);u.mP.value.copy(cam.projectionMatrix);u.px.value.set(1/this.w,1/this.h);fsPass(r,this.ao,this.a1);
   const b=U(this.blur);b.tD.value=D;b.nf.value.set(cam.near,cam.far);b.tA.value=this.a1.texture;b.d.value.set(2/this.w,0);fsPass(r,this.blur,this.a2);b.tA.value=this.a2.texture;b.d.value.set(0,2/this.h);fsPass(r,this.blur,this.a1);o.tO.value=this.a1.texture}else o.tO.value=this.white;
  const d=U(this.down),up=U(this.up);let src=A,sw=this.w,sh=this.h;this.b.forEach((t,i)=>{d.tA.value=src;d.px.value.set(1/sw,1/sh);d.th.value=i?0:.06;fsPass(r,this.down,t);src=t.texture;sw=t.width;sh=t.height});
  const ac=r.autoClear;r.autoClear=false;for(let i=this.b.length-1;i>0;i--){const s=this.b[i];up.tA.value=s.texture;up.px.value.set(1/s.width,1/s.height);up.k.value=.95;fsPass(r,this.up,this.b[i-1])}r.autoClear=ac;o.tB.value=this.b[0].texture;
  const sp=sun.clone().multiplyScalar(500).add(cam.position).project(cam),vis=sp.z<1?clamp(1.5-Math.max(Math.abs(sp.x),Math.abs(sp.y))*.8):0;o.ray.value=0;o.tR.value=this.black;
  if(q.rays&&vis>0){const u=U(this.rays);u.tA.value=A;u.tD.value=D;u.s.value.set(sp.x*.5+.5,sp.y*.5+.5);u.asp.value=this.w/this.h;fsPass(r,this.rays,this.ry);o.tR.value=this.ry.texture;o.ray.value=vis*.5}
  {const now=performance.now(),l=U(this.lum);l.tA.value=A;l.tP.value=this.l0.texture;l.k.value=this.snap?1:1-Math.exp(-Math.min(.1,(now-this.last)/1000)*1.6);this.last=now;this.snap=false;fsPass(r,this.lum,this.l1);[this.l0,this.l1]=[this.l1,this.l0];o.tL.value=this.l0.texture}
  o.tA.value=A;o.res.value.set(this.w,this.h);fsPass(r,this.out,this.ldr);const f=U(this.fx);f.tA.value=this.ldr.texture;f.px.value.set(1/this.w,1/this.h);f.t.value=o.t.value;fsPass(r,this.fx,null)}}
