import {engineState} from './particleState'
import {measure,N} from './contact'
// Transform feedback integrator. RGBA position snapshot is shared by all neighbor reads.
export function simulation(g,initial,s,mesh,speed0){
 const n=s.count, w=100,h=n/w, p=g.createProgram(),buffers=[];
 if(h%1||h>g.getParameter(g.MAX_TEXTURE_SIZE))throw Error('Unsupported count');
 function shader(type,src){let a=g.createShader(type);g.shaderSource(a,src);g.compileShader(a);if(!g.getShaderParameter(a,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(a));g.attachShader(p,a);g.deleteShader(a)}
 shader(g.VERTEX_SHADER,`#version 300 es
 precision highp float;
 layout(location=0)in vec3 x;layout(location=1)in vec3 v;layout(location=2)in vec3 orbit;
 layout(location=5)in vec3 tri;layout(location=6)in vec3 bary;
 layout(location=7)in vec3 alt;layout(location=8)in vec3 weights;
 uniform highp sampler2D model;
 uniform vec4 transformData;
 vec3 samplePoint(vec3 idx,vec3 b){return texelFetch(model,ivec2(int(idx.x),0),0).xyz*b.x+texelFetch(model,ivec2(int(idx.y),0),0).xyz*b.y+texelFetch(model,ivec2(int(idx.z),0),0).xyz*b.z;}
 layout(location=3)in float seed;layout(location=4)in float linkId;
 uniform highp sampler2D history;uniform vec4 clockData,probe,wind,force,rangeData,waves[4],spiral[2];uniform vec4 amps;uniform vec2 swirl;
 out vec4 pos;out vec3 vel;out vec4 meter;out vec4 contacts;
 void main(){float time=clockData.x,dt=clockData.y;vec3 dest=samplePoint(tri,bary);
 float phase=seed*6.28318530718;
 if(seed>.18){float swapPhase=.5+.5*sin(time*.00063*(.75+seed*.65)+seed*11.7);if(swapPhase>.76)dest=mix(dest,samplePoint(alt,weights),smoothstep(.76,1.,swapPhase)*.34);}
 if(seed>.58){float lift=smoothstep(.76,1.,.5+.5*sin(time*.00021*(.75+seed*.55)+seed*19.4))*smoothstep(.58,1.,seed)*.94;
 if(lift>0.)dest=mix(dest,vec3(dot(orbit.xz,transformData.xy),orbit.y+.04*sin(time*.0009+phase),orbit.z*transformData.x-orbit.x*transformData.y),lift);}
 dest+=.01*sin(time*.0016+phase*2.)*vec3(seed-.5,.65-seed,sin(phase));
 vec3 pivot=vec3(-.34,.05,-.13);dest=pivot+(dest-pivot)*transformData.z;dest.x+=transformData.w;
 vec3 d=dest-x;float r=max(length(d),.0001);vec3 a=d/r*clockData.z*(.18+min(1.45,r)*.74)-vec3(0,.008,0);
 float j=(.44+(1.-smoothstep(.03,.32,r))*.96)*force.x;
 a+=vec3(sin(time*.0018+seed*23.7)+sin(time*.0032+seed*7.1)*.43,(cos(time*.00155+seed*15.2)+sin(time*.0026+seed*5.3)*.38)*.58,(sin(time*.0021+seed*12.4)+cos(time*.0035+seed*8.7)*.40)*.8)*j;
 int id=int(linkId);vec3 l=texelFetch(history,ivec2(id%100,id/100),0).xyz-x;float ld=max(.001,length(l));float impact=0.;if(ld<.16&&id!=gl_VertexID){a+=l/ld*(clamp((ld-.055-seed*.035)*1.5,-.12,.12)-max(0.,.028-ld)*15.);impact=max(0.,dot(v,l)/ld-.1)*(1.-smoothstep(.035,.16,ld))*.16;}
 vec3 q=x-probe.xyz;float m=length(q),touch=0.,direct=0.;if(m<probe.w&&m>.0001){float f=pow(1.-m/probe.w,1.85);a+=(q/m*vec3(19,19,13)+vec3(wind.xy*(2.1+7.5*wind.z),(wind.x*.65-wind.y*.22)*3.2*wind.z))*f*force.y;touch=f*(.35+wind.z*1.15);direct=touch;}
 for(int i=0;i<4;i++){if(amps[i]==0.)continue;q=x-waves[i].xyz;m=max(.001,length(q));float edge=max(0.,1.-abs(m-waves[i].w)/.12);a+=q/m*edge*edge*amps[i]*24.;direct+=edge*amps[i]*.82;}
 for(int i=0;i<2;i++){if(spiral[i].w==0.)continue;q=x-spiral[i].xyz;m=length(q);if(m<rangeData.x&&m>.012){float f=pow(1.-m/rangeData.x,1.28)*spiral[i].w;a+=f*(vec3(-q.y,q.x,0)/max(.001,length(q.xy))*swirl[i]*31.-q*vec3(12,12,8.5)*force.z);direct+=f*.72;}}
 a-=(x-clamp(x,-force.w,force.w))*24.;vel=(v+a*dt)*clockData.w;pos=vec4(x+vel*dt,1.);gl_Position=pos;gl_PointSize=1.;float back=clamp(max(0.,dot(vel,d)/r-.16)*smoothstep(.065,.62,r)*.14,0.,1.);meter=vec4(length(vel),smoothstep(.12,1.25,r),direct,touch);contacts=vec4(back,impact,(rangeData.y>.5?x.x:fract(seed*13.37+probe.x*.19+probe.y*.11)*(direct+back+impact)),direct+back+impact);
 }`);shader(g.FRAGMENT_SHADER,`#version 300 es
 precision mediump float;out vec4 c;void main(){c=vec4(0);}`);g.transformFeedbackVaryings(p,['pos','vel','meter','contacts'],g.SEPARATE_ATTRIBS);g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
 const A=g.ARRAY_BUFFER,B=g.TRANSFORM_FEEDBACK_BUFFER;function buf(data){let b=g.createBuffer();buffers.push(b);g.bindBuffer(A,b);g.bufferData(A,data,g.DYNAMIC_COPY);return b}
 const packed=new Float32Array(n*4);for(let i=0;i<n*3;i++)packed[i+Math.floor(i/3)]=initial[i];let x=buf(packed),y=buf(packed),v=buf(speed0||n*12),u=buf(n*12),orbit=buf(s.orbitBase),seed=buf(s.seed),links=buf(Float32Array.from(s.link)),meters=[buf(n*16),buf(n*16)],tex=g.createTexture(),vao=g.createVertexArray();g.bindTexture(g.TEXTURE_2D,tex);g.texStorage2D(g.TEXTURE_2D,1,g.RGBA32F,w,h);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);
 const model=g.createTexture(),width=mesh.length/3;
 if(width>g.getParameter(g.MAX_TEXTURE_SIZE))throw Error('mesh exceeds texture width');
 g.bindTexture(g.TEXTURE_2D,model);g.texStorage2D(g.TEXTURE_2D,1,g.RGB32F,width,1);
 for(const f of [g.TEXTURE_MAG_FILTER,g.TEXTURE_MIN_FILTER])g.texParameteri(g.TEXTURE_2D,f,g.NEAREST);
 const pack=(a,b,c)=>{const arr=new Float32Array(n*3);for(let i=0;i<n;i++){arr[3*i]=a[i];arr[3*i+1]=b[i];arr[3*i+2]=c[i]}return buf(arr)};
 const fixed=[orbit,seed,links,pack(s.triA,s.triB,s.triC),pack(s.ba,s.bb,s.bc),pack(s.triA2,s.triB2,s.triC2),pack(s.ba2,s.bb2,s.bc2)];
 const attribute=(b,i,size)=>{g.bindBuffer(A,b);g.enableVertexAttribArray(i);g.vertexAttribPointer(i,size,g.FLOAT,false,0,0)};
 g.bindVertexArray(vao);fixed.forEach((b,k)=>attribute(b,k+2,k===1||k===2?1:3));g.bindVertexArray(null);
 g.useProgram(p);g.uniform1i(g.getUniformLocation(p,'model'),1);
 const loc=Object.fromEntries('transformData clockData probe wind force rangeData waves spiral amps swirl'.split(' ').map(k=>[k,g.getUniformLocation(p,k)])),wave=new Float32Array(16),amp=new Float32Array(4),spiral=new Float32Array(8),swirl=new Float32Array(2);
 let clock=0,stamp=0;const snapshot=buf(N*32),points=new Float32Array(N*8),before=points.subarray(0,N*4),after=points.subarray(N*4);
 const size=Math.min(n,512),read=[buf(size*16),buf(size*16)],data=[new Float32Array(size*4),new Float32Array(size*4)],sums=new Float64Array(8);let sampled=false,sync=null,offset=0,frame=0;
 return {restore(dst,speeds){
 g.bindBuffer(g.COPY_READ_BUFFER,x);g.getBufferSubData(g.COPY_READ_BUFFER,0,packed);
 for(let i=0;i<n*3;i++)dst[i]=packed[i+Math.floor(i/3)]
 g.bindBuffer(g.COPY_READ_BUFFER,v);g.getBufferSubData(g.COPY_READ_BUFFER,0,speeds);g.bindBuffer(g.COPY_READ_BUFFER,null)
 },get current(){return x},get previous(){return y},dispose(){if(sync)g.deleteSync(sync);buffers.forEach(b=>g.deleteBuffer(b));g.deleteVertexArray(vao);g.deleteProgram(p);g.deleteTexture(tex);g.deleteTexture(model)},step(target,time,dt,magnet,damping,t,ptr,hot,speed,ws,vs,vr,bound){
 clock+=dt; if(sync&&g.clientWaitSync(sync,0,0)!==g.TIMEOUT_EXPIRED){g.deleteSync(sync);sync=null;if(stamp&&engineState.grain&&!engineState.muted){g.bindBuffer(g.COPY_READ_BUFFER,snapshot);g.getBufferSubData(g.COPY_READ_BUFFER,0,points);measure(before,4,0);measure(after,4,stamp)}sums.fill(0);for(let i=0;i<2;i++){g.bindBuffer(g.COPY_READ_BUFFER,read[i]);g.getBufferSubData(g.COPY_READ_BUFFER,0,data[i]);for(let k=0;k<size*4;k++)sums[i*4+(k%4)]+=data[i][k]*n/size}g.bindBuffer(g.COPY_READ_BUFFER,null);
 if(sampled){sums[6]=sums[7]*.5;if(engineState.resonance&&!engineState.grain&&!engineState.kinetic){const z=engineState.zones;z.fill(0);for(let k=0;k<size*4;k+=4){const i=data[1][k+2]<-.36?0:data[1][k+2]>.36?2:1;z[i]+=(data[0][k+2]+data[1][k]*.55+data[1][k+1]*8)/size;z[3+i]+=data[1][k+1]/size}}}}

 g.bindVertexArray(vao);g.useProgram(p);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,tex);g.bindBuffer(g.PIXEL_UNPACK_BUFFER,x);g.texSubImage2D(g.TEXTURE_2D,0,0,0,w,h,g.RGBA,g.FLOAT,0);g.bindBuffer(g.PIXEL_UNPACK_BUFFER,null);
 attribute(x,0,4);attribute(v,1,3);
 g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,model);g.texSubImage2D(g.TEXTURE_2D,0,0,0,width,1,g.RGB,g.FLOAT,target);g.activeTexture(g.TEXTURE0);
 g.uniform4f(loc.transformData,Math.cos(time*.00019),Math.sin(time*.00019),t.horseScale,t.horseOffsetX);
 g.uniform4f(loc.clockData,time,dt,magnet,damping);g.uniform4f(loc.probe,ptr.x,ptr.y,ptr.z,hot?.94*t.pointerRadius:0);g.uniform4f(loc.wind,ptr.vx,ptr.vy,speed,0);g.uniform4f(loc.force,t.jitter,t.pointerForce,t.vortexStrength,bound);g.uniform4f(loc.rangeData,vr,engineState.resonance?1:0,0,0);amp.fill(0);spiral.fill(0);ws.forEach((e,i)=>{let age=(time-e.started)/1000;wave.set([e.origin.x,e.origin.y,e.origin.z,.045+age*4.35*t.waveRadius],4*i);amp[i]=Math.exp(-age*1.95)*e.strength});vs.forEach((e,i)=>{spiral.set([e.origin.x,e.origin.y,e.origin.z,Math.pow(Math.max(0,1-(time-e.started)/e.duration),.56)],4*i);swirl[i]=e.spin});g.uniform4fv(loc.waves,wave);g.uniform4fv(loc.amps,amp);g.uniform4fv(loc.spiral,spiral);g.uniform2fv(loc.swirl,swirl);
 ;[y,u,...meters].forEach((b,i)=>g.bindBufferBase(B,i,b));g.enable(g.RASTERIZER_DISCARD);g.beginTransformFeedback(g.POINTS);g.drawArrays(g.POINTS,0,n);g.endTransformFeedback();g.disable(g.RASTERIZER_DISCARD);for(let i=0;i<4;i++)g.bindBufferBase(B,i,null);g.bindVertexArray(null);[x,y]=[y,x];[u,v]=[v,u];
 if(!sync&&((engineState.grain&&engineState.audioCtx&&!engineState.muted)||frame++%2===0)){sampled=engineState.resonance;stamp=0;if(engineState.grain&&engineState.audioCtx&&!engineState.muted){stamp=dt;g.bindBuffer(g.COPY_READ_BUFFER,y);g.bindBuffer(g.COPY_WRITE_BUFFER,snapshot);g.copyBufferSubData(g.COPY_READ_BUFFER,g.COPY_WRITE_BUFFER,0,0,N*16);g.bindBuffer(g.COPY_READ_BUFFER,x);g.copyBufferSubData(g.COPY_READ_BUFFER,g.COPY_WRITE_BUFFER,0,N*16,N*16)}for(let i=0;i<2;i++){g.bindBuffer(g.COPY_READ_BUFFER,meters[i]);g.bindBuffer(g.COPY_WRITE_BUFFER,read[i]);g.copyBufferSubData(g.COPY_READ_BUFFER,g.COPY_WRITE_BUFFER,offset*16,0,size*16)}offset=(offset+size)%(n-size+1);g.bindBuffer(g.COPY_READ_BUFFER,null);g.bindBuffer(g.COPY_WRITE_BUFFER,null);sync=g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE,0);g.flush()}return sums}}
}
