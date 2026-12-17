import {engineState} from './particleState'
// Fixed, deterministic sample of the randomly distributed surface. Count inward crossings once.
export const N=1536
const head=new Int32Array(32768),next=new Int32Array(N),prev=new Float32Array(3*N),R=.049,R2=R*R
const hash=(x,y,z)=>((x*73856093)^(y*19349663)^(z*83492791))&32767
let last=0
export function measure(a,stride,time){
 const dt=time-last;last=time;head.fill(-1);let hits=0,power=0,peak=0,pan=0,weight=0
 if(dt>0&&dt<.18)for(let i=0;i<N;i++){
  const o=i*stride,x=a[o],y=a[o+1],z=a[o+2],ix=Math.floor(x/(2*R)),iy=Math.floor(y/(2*R)),iz=Math.floor(z/(2*R))
  const X=Math.floor((x-R)/(2*R)),Y=Math.floor((y-R)/(2*R)),Z=Math.floor((z-R)/(2*R))
  for(let u=X;u<=X+1;u++)for(let v=Y;v<=Y+1;v++)for(let w=Z;w<=Z+1;w++){
   for(let j=head[hash(u,v,w)];j>=0;j=next[j]){
    const k=j*stride,dx=x-a[k],dy=y-a[k+1],dz=z-a[k+2],d=dx*dx+dy*dy+dz*dz;if(d>=R2)continue
    const l=i*3,m=j*3,px=prev[l]-prev[m],py=prev[l+1]-prev[m+1],pz=prev[l+2]-prev[m+2],before=px*px+py*py+pz*pz;if(before<R2)continue
    const speed=(Math.sqrt(before)-Math.sqrt(d))/dt;if(speed<.035)continue
    const e=Math.min(25,speed*speed);hits++;power+=e;peak=Math.max(peak,speed);weight+=e;pan+=e*(x+a[k])*.5
   }
  }
  const cell=hash(ix,iy,iz);next[i]=head[cell];head[cell]=i
 }
 for(let i=0;i<N;i++){prev[3*i]=a[i*stride];prev[3*i+1]=a[i*stride+1];prev[3*i+2]=a[i*stride+2]}
 engineState.contact={hits,power,peak,pan:Math.max(-1,Math.min(1,pan/(weight||1)*.77)),dt,at:performance.now()}
}
