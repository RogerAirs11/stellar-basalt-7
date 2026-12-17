const TAU=Math.PI*2
export type ParticleSurface={
  triA:Uint32Array;triB:Uint32Array;triC:Uint32Array;ba:Float32Array;bb:Float32Array;bc:Float32Array;
  triA2:Uint32Array;triB2:Uint32Array;triC2:Uint32Array;ba2:Float32Array;bb2:Float32Array;bc2:Float32Array;
  seed:Float32Array;scale:Float32Array;orbitBase:Float32Array;link:Uint32Array;group:Uint16Array;count:number;groupCount:number
}
function xorshift(seed:number){
  let state=seed>>>0||0x9e3779b9
  return ()=>{
    state^=state<<13
    state^=state>>>17
    state^=state<<5
    return (state>>>0)/4294967296
  }
}
export function buildSurface(base:Float32Array,indices:Uint32Array,count:number,groupCount:number):ParticleSurface{
  const triangleCount=Math.floor(indices.length/3)
  if(!triangleCount)throw new Error("Horse mesh has no triangles")
  const cumulative=new Float64Array(triangleCount)
  let total=0
  for(let t=0;t<triangleCount;t++){
    const ia=indices[t*3]*3,ib=indices[t*3+1]*3,ic=indices[t*3+2]*3
    const abx=base[ib]-base[ia],aby=base[ib+1]-base[ia+1],abz=base[ib+2]-base[ia+2]
    const acx=base[ic]-base[ia],acy=base[ic+1]-base[ia+1],acz=base[ic+2]-base[ia+2]
    const cx=aby*acz-abz*acy,cy=abz*acx-abx*acz,cz=abx*acy-aby*acx
    total+=Math.max(1e-8,.5*Math.hypot(cx,cy,cz))
    cumulative[t]=total
  }
  const triA=new Uint32Array(count),triB=new Uint32Array(count),triC=new Uint32Array(count),ba=new Float32Array(count),bb=new Float32Array(count),bc=new Float32Array(count)
  const triA2=new Uint32Array(count),triB2=new Uint32Array(count),triC2=new Uint32Array(count),ba2=new Float32Array(count),bb2=new Float32Array(count),bc2=new Float32Array(count)
  const seed=new Float32Array(count),scale=new Float32Array(count),orbitBase=new Float32Array(count*3),link=new Uint32Array(count),group=new Uint16Array(count)
  const random=xorshift(0x48525345)
  const findTriangle=(value:number)=>{let lo=0,hi=triangleCount-1;while(lo<hi){const mid=(lo+hi)>>>1;if(cumulative[mid]<value)lo=mid+1;else hi=mid}return lo}
  const sampleOne=(index:number,alt=false)=>{
    const tri=findTriangle(random()*total)
    const r1=Math.sqrt(random())
    const r2=random()
    const a=indices[tri*3],b=indices[tri*3+1],c=indices[tri*3+2]
    const wa=1-r1,wb=r1*(1-r2),wc=r1*r2
    if(alt){triA2[index]=a;triB2[index]=b;triC2[index]=c;ba2[index]=wa;bb2[index]=wb;bc2[index]=wc}
    else{triA[index]=a;triB[index]=b;triC[index]=c;ba[index]=wa;bb[index]=wb;bc[index]=wc}
  }
  for(let i=0;i<count;i++){
    sampleOne(i,false)
    sampleOne(i,true)
    seed[i]=random()
    scale[i]=0.48+Math.pow(random(),1.08)*.84
    const z=random()*2-1
    const a=random()*TAU
    const radius=1.58+random()*.58
    const s=Math.sqrt(Math.max(0,1-z*z))
    const o=i*3
    orbitBase[o]=Math.cos(a)*s*radius
    orbitBase[o+1]=z*(.88+random()*.38)
    orbitBase[o+2]=Math.sin(a)*s*radius
    link[i]=Math.floor(random()*count)
    group[i]=Math.floor(random()*groupCount)
  }
  return {triA,triB,triC,ba,bb,bc,triA2,triB2,triC2,ba2,bb2,bc2,seed,scale,orbitBase,link,group,count,groupCount}
}

