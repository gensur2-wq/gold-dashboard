// Live gold/silver ETF watchlist. Prefer Fundai's server-side market feed when configured;
// retain TSETMC only as a transparent fallback. Never synthesize live quotes.
const FEED_URL='https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const FUNDAI_URL='https://fundai.ir/api/data/v1/market/watch/';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36';
const GOLD_TARGETS=new Set(['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین'].map(norm));
const SILVER_TARGETS=new Set(['نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'].map(norm));
function norm(s){return String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();}
function positive(v){const x=Number(v);return Number.isFinite(x)&&x>0?x:null;}
function rialToToman(v){const x=positive(v);return x==null?null:Math.round(x/10);}
function shapeTsetmc(x){
 const levels=Array.isArray(x.blDs)?x.blDs.slice().sort((a,b)=>(Number(a.n)||0)-(Number(b.n)||0)):[];
 const bids=levels.filter(z=>positive(z.pmd)&&positive(z.qmd)),asks=levels.filter(z=>positive(z.pmo)&&positive(z.qmo));
 const bid=bids[0]||null,ask=asks[0]||null;
 const bidDepth=levels.reduce((s,z)=>s+(positive(z.qmd)||0),0),askDepth=levels.reduce((s,z)=>s+(positive(z.qmo)||0),0),depth=bidDepth+askDepth;
 const bp=rialToToman(bid?.pmd),ap=rialToToman(ask?.pmo);
 const spread=bp&&ap&&ap>=bp?((ap-bp)/((ap+bp)/2))*100:null;
 return {symbol:x.lva||'',assetClass:SILVER_TARGETS.has(norm(x.lva))?'نقره':'طلا',insCode:String(x.insCode||''),priceToman:rialToToman(x.pdv),priceSource:'last-trade',cumulativeVolume:positive(x.qtj),valueToman:positive(x.qtc)==null?null:Math.round(Number(x.qtc)/10),bestBidToman:bp,bestAskToman:ap,bidVolume:positive(bid?.qmd),askVolume:positive(ask?.qmo),spreadPercent:spread==null?null:Number(spread.toFixed(4)),bidDepth,askDepth,orderImbalance:depth?Number(((bidDepth-askDepth)/depth*100).toFixed(1)):null,lastTradeTime:x.hEven==null?null:String(x.hEven).padStart(6,'0')};
}
function shapeFundai(x){
 const symbol=x.symbol||x.name||'';
 const bp=rialToToman(x.best_bid_rial),ap=rialToToman(x.best_ask_rial);
 const bidValue=positive(x.bid_value_rial),askValue=positive(x.ask_value_rial);
 const depth=(bidValue||0)+(askValue||0);
 const spread=bp&&ap&&ap>=bp?((ap-bp)/((ap+bp)/2))*100:null;
 return {symbol,assetClass:SILVER_TARGETS.has(norm(symbol))?'نقره':'طلا',insCode:x.slug||null,priceToman:rialToToman(x.last_price_rial)||rialToToman(x.close_price_rial),priceSource:'Fundai-last-price',cumulativeVolume:positive(x.volume),valueToman:positive(x.value_rial)==null?null:Math.round(Number(x.value_rial)/10),bestBidToman:bp,bestAskToman:ap,bidVolume:positive(x.best_bid_volume),askVolume:positive(x.best_ask_volume),spreadPercent:spread==null?null:Number(spread.toFixed(4)),bidDepth:bidValue||null,askDepth:askValue||null,orderImbalance:depth?Number(((bidValue-askValue)/depth*100).toFixed(1)):null,lastTradeTime:x.changed_at_jalali_time||x.changed_at||null,source:'Fundai',stale:!!x.stale};
}
async function requestJson(url,headers,timeout=9000){
 const c=new AbortController(),t=setTimeout(()=>c.abort(),timeout);
 try{
  const r=await fetch(url,{signal:c.signal,headers});
  const p=await r.json().catch(()=>({}));
  if(!r.ok){
   const e=Error('HTTP '+r.status+': '+(p.detail||p.error||'خطای منبع'));
   e.status=r.status;e.providerPayload=p;e.requestId=r.headers.get('X-Request-Id');
   throw e;
  }
  return p;
 }finally{clearTimeout(t);}
}
async function fundaiFeed(key){
 const symbols=[...GOLD_TARGETS,...SILVER_TARGETS];
 const batches=[symbols.slice(0,50),symbols.slice(50)];
 const results=await Promise.all(batches.filter(a=>a.length).map(async batch=>{
  const url=FUNDAI_URL+'?symbols='+encodeURIComponent(batch.join(','));
  return requestJson(url,{Authorization:'Bearer '+key,Accept:'application/json','User-Agent':'GoldDashboard/1.0'},12000);
 }));
 const rows=results.flatMap(p=>Array.isArray(p.data)?p.data:[]);
 const wanted=new Set(symbols);
 const funds=rows.filter(x=>wanted.has(norm(x.symbol))).map(shapeFundai);
 if(!funds.length)throw Error('فاندای پاسخ موفق داد اما هیچ‌یک از نمادهای فهرست ۵۳‌تایی پیدا نشد');
 const meta=results.map(x=>x.meta||{});
 return {funds,meta,marketOpen:meta.some(x=>x.market_open===true),updatedAt:meta.map(x=>x.updated_at).filter(Boolean).sort().at(-1)||null,stale:meta.some(x=>x.stale===true)};
}
async function tsetmcFeed(){
 const p=await requestJson(FEED_URL,{'User-Agent':UA,Accept:'application/json','Accept-Language':'fa-IR,fa;q=0.9,en;q=0.5'},8000);
 const rows=p?.marketwatch||p?.marketWatch||p?.data;
 if(!Array.isArray(rows))throw Error('ساختار فید TSETMC قابل شناسایی نیست');
 const funds=rows.filter(x=>(GOLD_TARGETS.has(norm(x.lva))||SILVER_TARGETS.has(norm(x.lva)))&&x.insCode).map(shapeTsetmc);
 return {funds,marketOpen:null,updatedAt:null,stale:false};
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, no-cache, must-revalidate, max-age=0');
 res.setHeader('CDN-Cache-Control','no-store');res.setHeader('Vercel-CDN-Cache-Control','no-store');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const key=process.env.FUNDAI_API_KEY;
 if(key){
  try{
   const data=await fundaiFeed(key);
   return res.status(200).json({ok:true,source:'FUNDAI',sourceUrl:'https://fundai.ir/developers',observedAt:new Date().toISOString(),sourceUpdatedAt:data.updatedAt,marketOpen:data.marketOpen,stale:data.stale,intervalSeconds:2,count:data.funds.length,universeSize:GOLD_TARGETS.size+SILVER_TARGETS.size,goldCount:GOLD_TARGETS.size,silverCount:SILVER_TARGETS.size,matchedSymbols:data.funds.map(x=>x.symbol),missingSymbols:[...GOLD_TARGETS,...SILVER_TARGETS].filter(s=>!data.funds.some(x=>norm(x.symbol)===s)),funds:data.funds,note:'داده از API فاندای دریافت شده است. واحد قیمت‌ها تومان و واحدهای ورودی API ریال است؛ timestamp منبع باید کنترل شود.'});
  }catch(e){
   // Preserve Fundai's no-credit diagnostics without exposing the API key.
   const p=e.providerPayload||{};
   const status=e.status===402?402:502;
   return res.status(status).json({ok:false,source:'FUNDAI',observedAt:new Date().toISOString(),error:e.name==='AbortError'?'مهلت اتصال به فاندای تمام شد':e.message,providerCode:p.detail||p.error||null,credits:p.credits??p.data?.credits??null,needed:p.needed??p.data?.needed??null,buyUrl:p.buy_url??p.data?.buy_url??null,requestId:e.requestId||null,note:'خطای منبع ثبت شد؛ هیچ fallback یا قیمت ساختگی استفاده نشده است.'});
  }
 }
 try{
  const data=await tsetmcFeed();
  const targets=[...GOLD_TARGETS,...SILVER_TARGETS];
  const matchedSymbols=data.funds.map(x=>x.symbol);
  const matched=new Set(matchedSymbols.map(norm));
  const missingSymbols=targets.filter(s=>!matched.has(s));
  return res.status(200).json({ok:true,source:'TSETMC',fundaiKeyConfigured:Boolean(key),observedAt:new Date().toISOString(),intervalSeconds:10,count:data.funds.length,universeSize:targets.length,goldCount:GOLD_TARGETS.size,silverCount:SILVER_TARGETS.size,matchedSymbols,missingSymbols,funds:data.funds,note:'فید مستقیم TSETMC؛ برای استفاده از مسیر جایگزین سمت سرور، FUNDAI_API_KEY را در محیط Production تنظیم کنید.'});
 }catch(e){return res.status(502).json({ok:false,source:'TSETMC',fundaiKeyConfigured:Boolean(key),observedAt:new Date().toISOString(),error:e.name==='AbortError'?'مهلت اتصال به TSETMC تمام شد':e.message,note:'هیچ قیمت نمونه‌ای جایگزین داده زنده نشده است.'});}
}
