import {chromium} from 'playwright'; import fs from 'fs'; import http from 'http'; import {execSync} from 'child_process';
fs.mkdirSync('shots',{recursive:true});
const syms=['NSE:NIFTY','BSE:SENSEX','NSE:BANKNIFTY','NSE:INDIAVIX','BSE:BANKEX','BSE:RELIANCE','NSE:RELIANCE','SGX:IN1!','CAPITALCOM:INDIA50','PEPPERSTONE:IND50','OANDA:IN50USD','FOREXCOM:IN50','SKILLING:INDIA50','FX_IDC:USDINR','TVC:GOLD','TVC:UKOIL','FOREXCOM:SPXUSD'];
const s=JSON.stringify(syms.map(x=>({proName:x,title:x})));
const quote=syms.map(x=>`<p>${x}</p><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-single-quote.js" async>{"symbol":"${x}","width":350,"isTransparent":false,"colorTheme":"light","locale":"en"}</script></div>`).join('');
const pages={
 '/tape':`<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div><script src="https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js" async>{"symbols":${s},"showSymbolLogo":false,"isTransparent":false,"displayMode":"regular","colorTheme":"light","locale":"en"}</script></div>`,
 '/quote':quote,
 '/wc':`<script type="module" src="https://widgets.tradingview-widget.com/w/en/tv-ticker-tape.js"></script><tv-ticker-tape symbols="${syms.join(',')}"></tv-ticker-tape>`};
http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<!DOCTYPE html><body style="font-family:sans-serif">'+(pages[q.url]||''))}).listen(8080);
const b=await chromium.launch(); 
for(const k of Object.keys(pages)){const p=await b.newPage({viewport:{width:1280,height:k=='/quote'?2600:160}});let n=0;p.on('response',async r=>{try{n+=(await r.body()).length}catch{}});
 try{await p.goto('http://localhost:8080'+k);await p.waitForTimeout(15000);await p.screenshot({path:'shots'+k+'.png'});
 console.log('\n##',k,'bytes',n);for(const f of p.frames())console.log((await f.evaluate(()=>document.body.innerText).catch(()=>'')).replace(/\n+/g,' | ').slice(0,900))}catch(e){console.log(k,e.message)}}
const g=await b.newPage();
for(const u of ['https://www.tradingview.com/widget-docs/markets','https://www.tradingview.com/policies/','https://www.tradingview.com/widget-docs/faq/general/','https://www.tradingview.com/symbols/BSE-SENSEX/'])try{const r=await g.goto(u,{timeout:30000});await g.waitForTimeout(2000);const t=await g.evaluate(()=>document.body.innerText+'\nLINKS '+[...document.links].map(a=>a.href).filter(h=>/market|pdf|tariff|pric/i.test(h)).join(' '));fs.writeFileSync('shots/'+u.replace(/\W+/g,'_').slice(8)+'.txt',r.status()+'\n'+t);console.log('\n##',u,r.status(),t.length)}catch(e){console.log(u,e.message.slice(0,200))}
await b.close();
for(const f of ['BSEInformationProductsPricingSheet','Information_Products_Pricing_Sheet'])try{execSync(`curl -sSL --http1.1 -A 'Mozilla/5.0 (compatible; MKTFlashCheck/1.0)' -m 40 -o shots/${f}.pdf https://www.bseindia.com/downloads1/${f}.pdf && pdftotext -layout shots/${f}.pdf shots/${f}.txt`,{stdio:'inherit'})}catch(e){console.log(f,'failed')}
try{execSync(`curl -sSL --http1.1 -A 'Mozilla/5.0 (compatible; MKTFlashCheck/1.0)' -m 40 -o shots/nse.pdf https://nsearchives.nseindia.com/web/mediaattachment/2026-03/NSE_Pricing_file_-_Domestic_clients_20260309171343.pdf && pdftotext -layout shots/nse.pdf shots/nse.txt`,{stdio:'inherit'})}catch(e){console.log('nse failed')}
process.exit(0);
