import * as T from 'three'
const str = `
varying vec3 rest;
float border(float d,float w){float aa=min(.02,max(fwidth(d),.0003));return 1.-smoothstep(w-aa*.5,w+aa*.5,abs(d));}
float lineDist(vec2 p,vec2 a,vec2 b){vec2 v=b-a;return length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.));}
float emblem(vec2 p){
 p=vec2(abs(p.x),p.y);
 float logo=min(length(vec2(p.x*1.75,p.y+.022))-.051,length(p-vec2(0.,.046))-.022);
 for(int i=0;i<4;i++){
  float j=float(i);float h=j<2.?1.:-1.;float k=mod(j,2.);
  vec2 a=vec2(.005,.045-j*.024),b=vec2(.076+.03*k,h*(.048-.024*k)),c=vec2(.111+.038*k,h*(.084-.053*k)),d=vec2(.104+.037*k,h*(.154-.082*k));
  logo=min(logo,min(lineDist(p,a,b)-.0068,min(lineDist(p,b,c)-.0055,lineDist(p,c,d)-.004)));
 }
 return logo;
}
float webGrid(vec2 p){
 float u=fract(p.x)-.5;
 float v=fract(p.y+.26*u*u)-.5;
 return min(.5-abs(u),.5-abs(v));
}
float hash3(vec3 p){p=fract(p*.3183099+.1)*17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
`
const heroFabric = `
 vec3 b=rest;float x=abs(b.x),y=b.y,z=b.z;
 float fibers=sin((x+z)*1190.)*sin((y-z)*1120.);
 float grain=hash3(floor(b*1321.));
 float noiseAmount=1.-smoothstep(.0001,.009,length(fwidth(b)));
 vec3 fabric=vec3(.009,.016,.036);
 float em=emblem(vec2(1.18*x,(y-1.502)*1.23));
 float side=atan(x,z-.02);
 bool sleeve=x>.218 && y>1.01;
 #if KIT==0
  float spiderEdge=min(min(.11+(y-1.2)*.22-x,y-1.135),1.8-y);
  bool crimson=(y>1.56&&x<.32)||(y>1.115&&x<.2&&y<1.188+x*.26)||(y>1.085&&x>.428)||y<.38+abs(x-.194)*.68||spiderEdge>0.;
  if(z<-.026&&y>1.21&&y<1.59)crimson=false;
  if(y>1.33&&y<1.63&&x>.26&&z<.001)crimson=true;
  fabric=crimson?vec3(.472,.007,.018):vec3(.011,.029,.109);
  vec2 grid=vec2(side*4.2,y*19.-x*.68);
  if(sleeve){
    vec3 arm=vec3(x,y,z)-vec3(.407,1.379,.020);
    vec3 axis=normalize(vec3(.154,-.147,.218));
    vec3 u=normalize(cross(axis,vec3(0.,0.,1.)));
    vec3 v=cross(axis,u);
    if(x>.382)grid=vec2(atan(dot(arm,u),dot(arm,v))*1.59,dot(arm,axis)*22.);
    else grid=vec2(atan(z-.022,x+y-1.802)*1.59,(x-y)*13.);
  }
  if(y<.52)grid=vec2(atan(x-.199,z-.02)*1.6,y*20.);
  float web=webGrid(grid);
  if(crimson){
   float clarity=1.-smoothstep(.002,.016,length(fwidth(b)));
   fabric=mix(fabric,vec3(.019,.006,.013),border(web,.034)*.93*clarity);
   fabric+=vec3(.072,.048,.043)*border(web-.042,.008)*clarity;
  }
  if(y<.017)fabric=vec3(.018,.009,.024);
  if(!crimson){
    float stitch=abs(x-.212+.042*sin(y*8.)+.017*z);
    fabric+=vec3(.008,.015,.031)*border(stitch,.0022);
    fabric*=.8+.31*smoothstep(.006,.018,stitch);
  }
  if(!sleeve&&y>1.27&&y<1.79){
   bool front=z>.025;
   float mark=front?em:emblem(vec2(x*.88,y-1.5));
   fabric=mix(fabric,front?vec3(.003,.005,.01):vec3(.99,.018,.012),1.-smoothstep(-.001,.001,mark));
  }
 #elif KIT==1
  fabric=vec3(.009,.012,.021);
  if(y<.49+x*.35||x>.433)fabric=vec3(.013,.015,.024);
  float jacket=abs(x-.115-.043*sin(y*14.));
  fabric+=vec3(.032)*border(jacket,.0015);
  float belt=abs(y-1.07+.045*x);
  if(belt<.045){
    fabric=vec3(.01,.011,.017);
    fabric+=vec3(.032)*border(belt-.039,.0017);
    if(abs(x-.096)<.012)fabric=vec3(.062,.07,.079);
    if(belt<.005 && abs(x-.122)<.086 && mod(x,.039)<.009)fabric=vec3(.22,.28,.33);
    if(z>.05&&x<.046&&belt<.034){
      fabric=vec3(.185,.214,.251);
      if(x<.035 && belt<.024)fabric=vec3(.018,.02,.027);
      if(x<.017&&belt<.003)fabric=vec3(.27,.299,.315);
    }
  }
  if(y<.018)fabric=vec3(.001,.001,.002);
  if(y>1.16&&y<1.552&&x<.0035&&z>.05)fabric=vec3(.3);
  float neckline=1.55+x*1.6;
  if(y>1.686||y>neckline&&z>.068){
    noiseAmount=0.;
    fabric=vec3(.76,.383,.259);
    if(y>1.77&&y<1.846&&z>.12)fabric*=1.-max(0.,.1-abs(y-1.802))*.75;
  }
  if(abs(y-1.687)<.014&&x<.09)fabric=vec3(.014,.009,.021);
 #elif KIT==2
  float vein=sin(90.*(x+y*.5)+sin(z*84.)*.9+sin(y*53.)*1.75);
  fabric=vec3(.005,.007,.014)+vec3(.012,.017,.022)*smoothstep(.88,.995,vein);
  if(y>1.29&&y<1.69&&x<.251){
   float symbol=emblem(vec2(x*.65,(y-1.503)*.79));
   fabric=mix(fabric,vec3(.75,.765,.83),1.-smoothstep(.002,.005,symbol));
  }
 #elif KIT==3
  float rib=fract((y-.48*abs(x-.06))*19.+z*.5);
  fabric=mix(vec3(.003,.009,.008),vec3(.006,.034,.023),smoothstep(.05,.22,rib));
  if(y>1.41&&x<.26)fabric=vec3(.008,.043,.029);
  if(abs(y-1.139)<.043)fabric=vec3(.033,.014,.075);
  if(sleeve&&x>.49)fabric=vec3(.046,.016,.088);
  fabric+=vec3(.009,.024,.015)*border(abs(x-.132)-abs(z)*.24,.009);
 #else
  fabric=y>1.119&&y<1.683&&x<.39?vec3(.38,.092,.008):vec3(.023,.02,.028);
  if(y>1.76&&y<1.88)fabric=vec3(.006);
  if(y>1.859&&y<1.881&&z>.11)fabric=vec3(.9,.35,.09);
 #endif
 diffuseColor.rgb=fabric*(1.+noiseAmount*(.13*fibers+.155*(grain-.5)));
`
export function textile(k) {
  const m = new T.MeshStandardMaterial({
    roughness: [0.465, 0.39, 0.35, 0.33, 0.71][k],
    metalness: [0.17, 0.23, 0.29, 0.62, 0.05][k],
    defines: { STANDARD: '', KIT: k },
  })
  m.onBeforeCompile = (shader) => {
    const anatomical = k < 3
    shader.vertexShader =
      (anatomical ? 'attribute vec3 tailor;\n' : '') +
      'varying vec3 rest;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n rest=' +
          (anatomical ? 'tailor' : 'position') +
          ';',
      )
    shader.fragmentShader =
      str +
      shader.fragmentShader
        .replace('#include <color_fragment>', heroFabric)
        .replace(
          '#include <metalnessmap_fragment>',
          `
    #include <metalnessmap_fragment>
    #if KIT==1
      if(rest.y>1.686 || (rest.y>neckline && rest.z>.068)){
        roughnessFactor=.62;
        metalnessFactor=0.;
      }
    #elif KIT==0
      if(rest.y<1.08)roughnessFactor=.545;
    #endif
  `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
    float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.8);
    if(KIT==1 && rest.y>1.686){rim*=.1;outgoingLight=mix(outgoingLight,diffuseColor.rgb,.225);}
    outgoingLight+=mix(vec3(.042,.118,.19),vec3(.22,.075,.014),normal.x*.5+.5)*rim;
    #include <opaque_fragment>
  `,
        )
  }
  m.customProgramCacheKey = () => 'weave' + k
  return m
}
