const u='https://eservices.mas.gov.sg/fid/institution/print?sector=Payments&category=Major+Payment+Institution&activity=Digital+Payment+Token+Service';
const r=await fetch(u,{headers:{'user-agent':'cryptostatements-registers (GitHub Actions; nightly public-register re-read)'}}); const t=await r.text();
console.log('status',r.status,'len',t.length,'type',r.headers.get('content-type'));
const x=t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ');
console.log('text len',x.length,'coinbase',x.toUpperCase().indexOf('COINBASE'),'okx',x.toUpperCase().indexOf('OKX'));
console.log(x.slice(0,1500));
