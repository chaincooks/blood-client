// An original 10 s piece: a fast plucked arpeggio in A minor, a breath, then one deep hit with the logo.
import fs from 'fs'
const R=44100,N=R*10,L=new Float64Array(N),Rr=new Float64Array(N),send=[new Float64Array(N),new Float64Array(N)]
let seed=7;const rnd=()=>((seed=Math.imul(seed^seed>>>15,2246822519)+0x9e3779b9|0)>>>0)/2**32*2-1
const hz=m=>440*2**((m-69)/12)
function add(i,v,pan,wet){if(i<0||i>=N)return;const l=Math.cos((pan+1)*Math.PI/4),r=Math.sin((pan+1)*Math.PI/4);L[i]+=v*l;Rr[i]+=v*r;send[0][i]+=v*l*wet;send[1][i]+=v*r*wet}
function pluck(t,m,vel,pan,wet=.35,len=1.3){const f=hz(m),s=t*R|0,P=R/f,buf=new Float64Array(Math.ceil(P)+2);let lp=0
  for(let i=0;i<buf.length;i++){lp+=.55*(rnd()-lp);buf[i]=lp}
  // A plucked string with a soft bell on top.
  let w=0,y=0;const n=len*R|0,damp=.9965-Math.min(f/220000,.004)
  const D=Math.floor(P),fr=P-D;const ring=new Float64Array(n+D+2);for(let i=0;i<=D+1;i++)ring[i]=buf[i%buf.length]
  for(let i=0;i<n;i++){const j=i+D+1,a=ring[j-D]*(1-fr)+ring[j-D-1]*fr;y+=.62*(a-y);ring[j]=y*damp
    const e=i/R,att=Math.min(1,i/60),bell=Math.sin(2*Math.PI*f*e+1.4*Math.exp(-e*16)*Math.sin(2*Math.PI*f*3.01*e))*Math.exp(-e*5.2)*.5+Math.sin(2*Math.PI*f*2*e)*Math.exp(-e*9)*.16
    add(s+i,(a*1.25+bell)*vel*att*Math.min(1,(n-i)/2000),pan,wet)}}
// Chords last eight notes; the last bar stops short, so the hit has room.
const bars=[[57,60,64,71,72,76],[53,60,64,69,72,77],[55,60,64,67,72,79],[52,59,64,67,71,76],[53,60,65,69,72,76],[55,59,62,67,74,79]]
const shape=[[0,2,4,3,5,4,2,1],[0,2,5,4,3,2,4,1]]
for(let k=0;k<42;k++){const bar=k>>3,t=k*.2+(k%2?.006:0),c=bars[bar],i=shape[bar%2][k%8],grow=.62+.38*Math.min(1,k/24);if(k>40)break
  pluck(t,c[i]+12*(i<1?0:0),(.30+(k%8===0?.09:0)+(k%4===2?.03:0))*grow,Math.sin(k*1.7)*.45)
  if(k>=16&&k%2===0)pluck(t+.1,c[(i+3)%6]+12,.10*grow,-Math.sin(k*1.7)*.7,.6,.9)
  if(k%8===0)pluck(t,c[0]-12,.26*grow,0,.25,1.8)}
// A pad that fills in from the light scene.
for(let b=2;b<5;b++)for(const m of bars[b].slice(1,4)){const s=b*1.6*R|0,n=1.9*R|0,f=hz(m);for(let i=0;i<n;i++){const e=i/n,a=Math.sin(Math.PI*e)**1.2*.022;add(s+i,(Math.sin(2*Math.PI*f*i/R)+Math.sin(2*Math.PI*f*1.004*i/R+1))*a,m%2?.5:-.5,.6)}}
// Sounds that go with the picture.
function whoosh(t0,t1,g){let a=0,b=0;for(let i=t0*R|0;i<t1*R;i++){const e=(i/R-t0)/(t1-t0),c=.02+.28*e*e;const x=rnd();a+=c*(x-a);b+=.012*(a-b);const v=(a-b)*g*Math.sin(Math.PI*Math.min(1,e*.97))**1*e*e;add(i,v,e*1.2-.6,.5)}}
whoosh(0,.44,.8);whoosh(2.75,3.24,.9);whoosh(5.05,5.5,.55);whoosh(6.35,6.84,1);whoosh(7.7,8.6,.8)
const tick=(t,g,f)=>{for(let i=0;i<900;i++)add((t*R|0)+i,(rnd()*.5+Math.sin(2*Math.PI*f*i/R))*Math.exp(-i/110)*g,.1,.12)}
for(let i=0;i<21;i++)tick(.92+i*.03,.022+.008*Math.abs(rnd()),2100+rnd()*500);for(let i=0;i<25;i++)tick(1.62+i*.026,.022+.008*Math.abs(rnd()),2100+rnd()*500)
tick(2.8,.16,900);tick(2.87,.09,1400)
// The hit.
{const s=8.6*R|0;let ph=0,lp=0;for(let i=0;s+i<N;i++){const e=i/R,f=43.65+70*Math.exp(-e*20);ph+=2*Math.PI*f/R;lp+=.09*(rnd()-lp);add(s+i,Math.tanh(1.7*Math.sin(ph))*Math.exp(-e*2.5)*.62*Math.min(1,i/30)+lp*Math.exp(-e*13)*.7,0,.22)}
for(const [m,p] of[[45,0],[57,-.4],[64,.4],[69,-.6],[72,.6],[76,.15]])pluck(8.6+Math.abs(p)*.02,m,.24,p,.75,1.4)}
// Echo, then a small hall.
{const d=.3*R|0,e=[new Float64Array(N),new Float64Array(N)];for(let i=0;i<N;i++){const a=i>=d?e[1][i-d]:0,b=i>=d?e[0][i-d]:0;e[0][i]=send[0][i]*.45+a*.38;e[1][i]=send[1][i]*.30+b*.38;if(i>=d){L[i]+=e[0][i-d]*.34;Rr[i]+=e[1][i-d]*.34;}}
const times=[1433,1777,2011,2399,2749,3163,3511,3989],Q=times.map(n=>new Float64Array(n)),low=new Float64Array(8);
for(let i=0;i<N;i++){const o=Q.map((q,k)=>{const v=q[i%times[k]];low[k]+=.42*(v-low[k]);return low[k]}),s=o.reduce((a,b)=>a+b)/4;for(let k=0;k<8;k++)Q[k][i%times[k]]=(o[k]-s)*.90+(k%2?send[1][i]:send[0][i])*.42;L[i]+=(o[0]+o[2]+o[4]+o[6])*.30;Rr[i]+=(o[1]+o[3]+o[5]+o[7])*.30}}
// Level: gentle saturation, fades, peak at -1 dB.
let sum=0;for(let i=0;i<N;i++)sum+=L[i]**2+Rr[i]**2;const g=.185/Math.sqrt(sum/N/2);let pk=0
for(let i=0;i<N;i++){const f=Math.min(1,i/200)*Math.min(1,(N-i)/(R*.45));L[i]=Math.tanh(L[i]*g*1.1)*f;Rr[i]=Math.tanh(Rr[i]*g*1.1)*f;pk=Math.max(pk,Math.abs(L[i]),Math.abs(Rr[i]))}
const w=(f,ch)=>{const o=Buffer.alloc(44+N*2*ch);o.write('RIFF',0);o.writeUInt32LE(36+N*2*ch,4);o.write('WAVEfmt ',8);o.writeUInt32LE(16,16);o.writeUInt16LE(1,20);o.writeUInt16LE(ch,22);o.writeUInt32LE(R,24);o.writeUInt32LE(R*2*ch,28);o.writeUInt16LE(2*ch,32);o.writeUInt16LE(16,34);o.write('data',36);o.writeUInt32LE(N*2*ch,40);for(let i=0;i<N;i++){const a=L[i]*.89/pk,b=Rr[i]*.89/pk;if(ch===2){o.writeInt16LE(a*32767|0,44+i*4);o.writeInt16LE(b*32767|0,46+i*4)}else o.writeInt16LE((a+b)/2*32767|0,44+i*2)}fs.writeFileSync(f,o)}
w('music.wav',2);w('mono.wav',1);console.log('peak before level',pk.toFixed(2))
