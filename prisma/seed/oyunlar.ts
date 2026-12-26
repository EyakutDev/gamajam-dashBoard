import { zipSync, strToU8 } from "fflate";

/**
 * Örnek etkinliklerin oyunları. Hepsi tarayıcıda gerçekten oynanır: tek canvas, dış bağımlılık yok.
 * localStorage ve çerez kullanmazlar; oyunlar sandbox içinde, ana sitenin oturumundan yalıtık çalışır.
 */
export type Mekanik = "topla" | "kos" | "yilan" | "tugla" | "hafiza";
export type Palet = [zemin: string, koyu: string, ana: string, vurgu: string];

const ORTAK = `
const c=document.getElementById("o"),x=c.getContext("2d"),W=320,H=180,K={};
const [ZEMIN,KOYU,ANA,VURGU]=AYAR.palet;let skor=0,durum="basla",dokun=null;
x.imageSmoothingEnabled=false;
const kutu=(a,b,g,y,r)=>{x.fillStyle=r;x.fillRect(Math.round(a),Math.round(b),g,y)};
const yazi=(m,a,b,p=8,r=KOYU,h="center")=>{x.fillStyle=r;x.font="bold "+p+"px monospace";x.textAlign=h;x.fillText(m,a,b)};
const rast=(a,b)=>a+Math.random()*(b-a);
addEventListener("keydown",e=>{if([" ","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key))e.preventDefault();if(e.repeat)return;K[e.key]=1;bas(e.key)});
addEventListener("keyup",e=>{K[e.key]=0});
const yer=e=>{const r=c.getBoundingClientRect();return[(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]};
c.addEventListener("pointerdown",e=>{dokun=yer(e);bas("dokun")});c.addEventListener("pointermove",e=>{if(dokun)dokun=yer(e)});addEventListener("pointerup",()=>{dokun=null});
function bas(t){if(durum!=="oyun"){if(t===" "||t==="Enter"||t==="dokun"){skor=0;durum="oyun";kur()}return}if(typeof tus==="function")tus(t)}
function bitti(){durum="bitti"}
let son=0;function dongu(t){const d=Math.min(.05,(t-son)/1000);son=t;kutu(0,0,W,H,ZEMIN);if(durum==="oyun"){adim(d);ciz();yazi("Skor "+skor,6,12,8,KOYU,"left")}else{arka();kutu(40,48,240,84,KOYU);kutu(42,50,236,80,ZEMIN);yazi(AYAR.ad,160,72,13,ANA);yazi(durum==="bitti"?"Skor: "+skor:AYAR.nasil,160,92,7);yazi(durum==="bitti"?"Yeniden: boşluk ya da dokun":"Başla: boşluk ya da dokun",160,112,8,ANA)}requestAnimationFrame(dongu)}
function arka(){for(let i=0;i<40;i++)kutu(i*37%W,i*53%H,8,8,i%3?ANA+"33":VURGU+"55")}
`;

const MEKANIK: Record<Mekanik, { nasil: string; kod: string }> = {
  topla: {
    nasil: "Sol/sağ ok: ışıkları topla, karanlıktan kaç",
    kod: `let p,L,can,s;function kur(){p=150;L=[];can=3;s=0}
function adim(d){const v=170*d;if(K.ArrowLeft)p-=v;if(K.ArrowRight)p+=v;if(dokun)p+=Math.sign(dokun[0]-10-p)*Math.min(v,Math.abs(dokun[0]-10-p));p=Math.max(0,Math.min(W-20,p));s-=d;if(s<0){s=Math.max(.28,.8-skor*.012);L.push({a:rast(4,W-12),b:-8,k:Math.random()<.3,h:rast(50,75)+skor*1.5})}
for(const l of L){l.b+=l.h*d;if(l.b>152&&l.b<170&&l.a+8>p&&l.a<p+20){l.yok=1;if(l.k){if(--can<1)bitti()}else skor++}}L=L.filter(l=>!l.yok&&l.b<H)}
function ciz(){kutu(0,170,W,10,KOYU);for(const l of L){kutu(l.a,l.b,8,8,l.k?KOYU:VURGU);if(!l.k)kutu(l.a+2,l.b+2,3,3,ZEMIN)}kutu(p,158,20,12,ANA);kutu(p+4,154,12,4,ANA);kutu(p+6,161,2,2,ZEMIN);kutu(p+12,161,2,2,ZEMIN);for(let i=0;i<can;i++)kutu(W-12-i*10,5,7,7,ANA)}`,
  },
  kos: {
    nasil: "Boşluk ya da yukarı ok: zıpla",
    kod: `let y,v,E,s,t;function kur(){y=0;v=0;E=[];s=1;t=0}
function tus(k){if((k===" "||k==="ArrowUp"||k==="dokun")&&y===0)v=235}
function adim(d){t+=d;const h=95+t*3;v-=620*d;y=Math.max(0,y+v*d);if(y===0&&v<0)v=0;s-=d;if(s<0){s=rast(.9,1.7);E.push({a:W,y:rast(12,26)|0})}for(const e of E){e.a-=h*d;if(e.a<50&&e.a+10>38&&y<e.y)bitti();if(!e.g&&e.a<30){e.g=1;skor++}}E=E.filter(e=>e.a>-20)}
function ciz(){for(let i=0;i<6;i++)kutu((i*70-t*20%70+350)%420-60,90+i%3*8,46,60,VURGU+"66");kutu(0,150,W,30,KOYU);for(const e of E){kutu(e.a,150-e.y,10,e.y,ANA);kutu(e.a+2,152-e.y,3,3,ZEMIN)}const f=t*8%2|0;kutu(38,136-y,12,10,KOYU);kutu(46,138-y,2,2,ZEMIN);kutu(39,146-y,4,4-f,KOYU);kutu(45,146-y,4,3+f,KOYU)}`,
  },
  yilan: {
    nasil: "Ok tuşları ya da dokunarak yön ver, izini büyüt",
    kod: `const N=10;let Y,d,q,f,s;function kur(){Y=[[8,8],[7,8],[6,8]];d=[1,0];q=[];s=0;yem()}
function yem(){do f=[Math.random()*32|0,2+(Math.random()*16|0)];while(Y.some(k=>k[0]===f[0]&&k[1]===f[1]))}
function tus(k){const o={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};let n=o[k];if(k==="dokun"){const a=dokun[0]/N-Y[0][0],b=dokun[1]/N-Y[0][1];n=Math.abs(a)>Math.abs(b)?[Math.sign(a),0]:[0,Math.sign(b)]}if(n)q.push(n)}
function adim(z){s-=z;if(s>0)return;s=Math.max(.07,.15-skor*.004);const n=q.shift();if(n&&(n[0]||n[1])&&(n[0]!==-d[0]||n[1]!==-d[1]))d=n;const b=[(Y[0][0]+d[0]+32)%32,Y[0][1]+d[1]];if(b[1]<2||b[1]>17||Y.some(k=>k[0]===b[0]&&k[1]===b[1]))return bitti();Y.unshift(b);if(b[0]===f[0]&&b[1]===f[1]){skor++;yem()}else Y.pop()}
function ciz(){kutu(0,18,W,2,KOYU);Y.forEach((k,i)=>kutu(k[0]*N,k[1]*N,9,9,i?(i%2?ANA:VURGU):KOYU));kutu(f[0]*N+1,f[1]*N+1,7,7,ANA);kutu(f[0]*N+3,f[1]*N+3,3,3,ZEMIN)}`,
  },
  tugla: {
    nasil: "Sol/sağ ok ya da parmak: duvarı renk renk aç",
    kod: `let p,t,B,can;function kur(){p=135;can=3;ser();B=[];for(let j=0;j<5;j++)for(let i=0;i<10;i++)B.push([i*32+1,22+j*11,j])}
function ser(){t={a:160,b:120,x:rast(-60,60),y:-105}}
function adim(d){const v=210*d;if(K.ArrowLeft)p-=v;if(K.ArrowRight)p+=v;if(dokun)p=dokun[0]-25;p=Math.max(0,Math.min(W-50,p));t.a+=t.x*d;t.b+=t.y*d;if(t.a<0||t.a>W-5){t.x*=-1;t.a=Math.max(0,Math.min(W-5,t.a))}if(t.b<16){t.y=Math.abs(t.y);t.b=16}if(t.y>0&&t.b>160&&t.b<168&&t.a+5>p&&t.a<p+50){t.y=-Math.abs(t.y)*1.02;t.x=(t.a-p-22)*5}if(t.b>H){if(--can<1)return bitti();ser()}const i=B.findIndex(k=>t.a+5>k[0]&&t.a<k[0]+30&&t.b+5>k[1]&&t.b<k[1]+9);if(i>-1){B.splice(i,1);t.y*=-1;skor++;if(!B.length)bitti()}}
function ciz(){for(const k of B)kutu(k[0],k[1],30,9,[ANA,VURGU,KOYU,ANA+"aa",VURGU+"aa"][k[2]]);kutu(p,165,50,6,KOYU);kutu(t.a,t.b,5,5,ANA);for(let i=0;i<can;i++)kutu(W-12-i*10,5,7,7,ANA)}`,
  },
  hafiza: {
    nasil: "Sırayı izle, ok tuşları ya da dokunuşla tekrarla",
    kod: `const Q=[[130,28,"ArrowUp"],[196,72,"ArrowRight"],[130,116,"ArrowDown"],[64,72,"ArrowLeft"]];let S,i,z,g,y;function kur(){S=[];yeni()}
function yeni(){S.push(Math.random()*4|0);i=0;z=.7;g=1;y=-1}
function tus(k){if(g)return;let n=Q.findIndex(q=>q[2]===k);if(k==="dokun")n=Q.findIndex(q=>dokun[0]>q[0]&&dokun[0]<q[0]+60&&dokun[1]>q[1]&&dokun[1]<q[1]+38);if(n<0)return;y=n;z=.2;if(S[i]!==n)return bitti();if(++i===S.length){skor++;g=2;z=.7}}
function adim(d){z-=d;if(z>0)return;if(g===1){if(y>-1){y=-1;z=.14;i++}else if(i<S.length){y=S[i];z=Math.max(.2,.5-S.length*.02)}else{g=0;i=0}}else if(g===2)yeni();else y=-1}
function ciz(){Q.forEach((q,n)=>{kutu(q[0],q[1],60,38,KOYU);kutu(q[0]+3,q[1]+3,54,32,n===y?ZEMIN:n%2?VURGU:ANA)});yazi(g===1?"izle":g===2?"güzel!":"sıra sende",160,96,8)}`,
  },
};

const html = (ad: string, zemin: string) => `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${ad}</title>
<style>html,body{margin:0;height:100%;background:${zemin};display:grid;place-items:center;overflow:hidden}canvas{width:min(100vw,177.7vh);aspect-ratio:16/9;image-rendering:pixelated;touch-action:none}</style>
<canvas id="o" width="320" height="180" tabindex="0" aria-label="${ad}"></canvas><script src="oyun.js"></script></html>`;

/** index.html + oyun.js + BENİOKU içeren gerçek bir HTML5 derlemesi. */
export function oyunDerle(o: { ad: string; mekanik: Mekanik; palet: Palet }) {
  const m = MEKANIK[o.mekanik];
  const js = `const AYAR=${JSON.stringify({ ad: o.ad, palet: o.palet, nasil: m.nasil })};${ORTAK}${m.kod}\nrequestAnimationFrame(dongu);`;
  const files = { "index.html": strToU8(html(o.ad, o.palet[0])), "oyun.js": strToU8(js), "BENIOKU.txt": strToU8(`${o.ad}\n${m.nasil}\nÖrnek etkinlik için hazırlanmış küçük bir oyundur.\n`) };
  return { files, zip: zipSync(files), nasil: m.nasil };
}
