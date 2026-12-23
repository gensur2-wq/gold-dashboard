// Read-only BrsApi diagnostics and normalized quote preview. Never returns the API key.
const URL='https://api.brsapi.ir/Tsetmc/AllSymbols.php';
const TARGETS=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const SILVER=new Set(['نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان']);
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\\s‌_-]/g,'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
const toman=v=>{const n=num(v);return n===null?null:n/10;};
const median=a=>{const x=a.filter(Number.isFinite).sort((p,q)=>p-q);if(!x.length)return null;const m=Math.floor(x.length/2);return x.length%2?x[m]:(x[m-1]+x[m])/2;};
function normalizeRow(x){
 const symbol=x.l18||x.symbol||x.name||'';
 const rawBid=num(x.pd1),rawAsk=num(x.po1),bestBid=rawBid,bestAsk=rawAsk;
 const bidVolume=num(x.qd1),askVolume=num(x.qo1);
 const spread=bestBid&&bestAsk&&bestAsk>=bestBid?((bestAsk-bestBid)/((bestAsk+bestBid)/2))*100:null;
 const bidDepth=Array.from({length:5},(_,i)=>num(x['qd'+(i+1)])||0).reduce((a,b)=>a+b,0);
 const askDepth=Array.from({length:5},(_,i)=>num(x['qo'+(i+1)])||0).reduce((a,b)=>a+b,0);
 const depth=bidDepth+askDepth,volume=num(x.tvol),rawValue=num(x.tval),rawLast=num(x.pl);
 const orderBook=Array.from({length:5},(_,i)=>({
  level:i+1,bidPriceToman:toman(x['pd'+(i+1)]),bidPriceRial:num(x['pd'+(i+1)]),bidVolume:num(x['qd'+(i+1)]),
  bidOrders:num(x['zd'+(i+1)]),askPriceToman:toman(x['po'+(i+1)]),askPriceRial:num(x['po'+(i+1)]),
  askVolume:num(x['qo'+(i+1)]),askOrders:num(x['zo'+(i+1)])
 }));
 return {
  symbol,assetClass:SILVER.has(norm(symbol))?'نقره':'طلا',isin:x.isin||null,
  priceToman:toman(rawLast),priceRial:rawLast,closePriceToman:toman(x.pc),prevCloseToman:toman(x.py),
  priceChangePercent:x.plp==null||x.plp===''?null:(Number.isFinite(Number(x.plp))?Number(x.plp):null),
  cumulativeVolume:volume,valueToman:toman(rawValue),valueRial:rawValue,
  averageTradePriceToman:volume&&rawValue?Number((rawValue/volume/10).toFixed(3)):null,
  bestBidToman:toman(rawBid),bestBidRial:rawBid,bidVolume,bestAskToman:toman(rawAsk),bestAskRial:rawAsk,askVolume,
  spreadPercent:spread===null?null:Number(spread.toFixed(5)),
  bidDepth,askDepth,orderImbalance:depth?Number(((bidDepth-askDepth)/depth*100).toFixed(2)):null,
  orderBook,lastTradeTime:x.time||null
 };
}
const HISTORY_KEY='gold-dashboard:brsapi-shadow:snapshots:v2';
const HISTORY_MAX=180;
function redisConfig(){const url=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;const token=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;return url&&token?{url:url.replace(/\/$/,''),token}:null;}
async function redisCommand(cfg,commands){const r=await fetch(cfg.url+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+cfg.token,'Content-Type':'application/json'},body:JSON.stringify(commands)});if(!r.ok)throw new Error('KV HTTP '+r.status);const out=await r.json();const bad=Array.isArray(out)&&out.find(x=>x.error);if(bad)throw new Error(bad.error);return out;}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, max-age=0');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const cfg=redisConfig();
 if(req.query?.history==='1'){
  if(!cfg)return res.status(503).json({ok:false,storageReady:false,error:'اتصال Redis تنظیم نشده است.'});
  try{const limit=Math.max(1,Math.min(HISTORY_MAX,Number.parseInt(req.query?.limit||'60',10)||60));const out=await redisCommand(cfg,[['LRANGE',HISTORY_KEY,0,limit-1]]);const history=(out?.[0]?.result||[]).map(x=>{try{return JSON.parse(x)}catch(_){return null}}).filter(Boolean);return res.status(200).json({ok:true,storageReady:true,count:history.length,history});}
  catch(e){return res.status(502).json({ok:false,storageReady:true,error:e.message});}
 }
 const key=process.env.BRSAPI_API_KEY;
 if(!key)return res.status(503).json({ok:false,source:'BRSAPI',error:'BRSAPI_API_KEY در محیط Production پیدا نشد.'});
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
 try{
  const r=await fetch(URL+'?key='+encodeURIComponent(key)+'&type=1',{signal:c.signal,headers:{Accept:'application/json','User-Agent':'GoldDashboard/1.0'}});
  const body=await r.text();let payload;
  try{payload=JSON.parse(body)}catch{return res.status(502).json({ok:false,source:'BRSAPI',httpStatus:r.status,error:'پاسخ JSON معتبر نیست',preview:body.slice(0,160)})}
  if(!r.ok)return res.status(502).json({ok:false,source:'BRSAPI',httpStatus:r.status,error:'درخواست BrsApi ناموفق بود',providerMessage:payload?.message||payload?.error||payload?.detail||null});
  const rows=Array.isArray(payload)?payload:(Array.isArray(payload.data)?payload.data:(Array.isArray(payload.result)?payload.result:null));
  if(!rows)return res.status(502).json({ok:false,source:'BRSAPI',error:'ساختار پاسخ قابل شناسایی نیست',topLevelKeys:Object.keys(payload||{}).slice(0,20)});
  const wanted=new Set(TARGETS.map(norm));
  const matchedRows=rows.filter(x=>wanted.has(norm(x.l18||x.symbol||x.name)));
  const funds=matchedRows.map(normalizeRow);
  const focus=matchedRows.find(x=>norm(x.l18||x.symbol||x.name)===norm('عیار'))||matchedRows[0];
  const sample=focus?normalizeRow(focus):null;
  const validPriceCount=funds.filter(x=>x.priceRial!==null).length;
  const validBookCount=funds.filter(x=>x.bestBidRial!==null&&x.bestAskRial!==null).length;
  const validValueCount=funds.filter(x=>x.valueRial!==null).length;
  const validSpreadCount=funds.filter(x=>x.spreadPercent!==null).length;
  const missingBidCount=funds.filter(x=>x.bestBidRial===null).length;
  const missingAskCount=funds.filter(x=>x.bestAskRial===null).length;
  const crossedBookCount=funds.filter(x=>x.bestBidRial!==null&&x.bestAskRial!==null&&x.bestBidRial>x.bestAskRial).length;
  const depths=funds.map(x=>x.bidDepth+x.askDepth).filter(x=>x>0);
  const medianDepth=median(depths);
  const depthOutliers=funds.filter(x=>medianDepth>0&&(x.bidDepth+x.askDepth)>medianDepth*10).map(x=>({symbol:x.symbol,totalDepth:x.bidDepth+x.askDepth,medianMultiple:Number(((x.bidDepth+x.askDepth)/medianDepth).toFixed(1))}));
  const turnoverChecks=funds.filter(x=>x.averageTradePriceToman!==null&&x.priceToman!==null).map(x=>({symbol:x.symbol,averageTradePriceToman:x.averageTradePriceToman,lastPriceToman:x.priceToman,averageToLastRatio:Number((x.averageTradePriceToman/x.priceToman).toFixed(3))}));
  const observedAt=new Date().toISOString();
  const capture=req.query?.capture==='1';
  let storage={storageReady:!!cfg,stored:false,captureRequested:capture};
  if(cfg&&capture){
   try{
    const previousRaw=await redisCommand(cfg,[['LRANGE',HISTORY_KEY,0,HISTORY_MAX-1]]);
    const previous=(previousRaw?.[0]?.result||[]).map(v=>{try{return JSON.parse(v)}catch(_){return null}}).filter(Boolean);
    const tehranDate=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
    const sameDay=previous.find(s=>tehranDate(s.observedAt)===tehranDate(observedAt));
    const priorBySymbol=new Map((sameDay?.funds||[]).map(x=>[norm(x.symbol),x]));
    const snapshot={observedAt,source:'BRSAPI',funds:funds.map(x=>{
     const prior=priorBySymbol.get(norm(x.symbol));
     const reset=!!prior&&((x.cumulativeVolume??0)<(prior.cumulativeVolume??0)||(x.valueToman??0)<(prior.valueToman??0));
     const minutes=prior?Math.max(0,(new Date(observedAt)-new Date(sameDay.observedAt))/60000):null;
     const deltaVolume=prior&&!reset&&x.cumulativeVolume!==null&&prior.cumulativeVolume!==null?x.cumulativeVolume-prior.cumulativeVolume:null;
     const deltaValueToman=prior&&!reset&&x.valueToman!==null&&prior.valueToman!==null?x.valueToman-prior.valueToman:null;
     const priceChangeSincePreviousPercent=prior&&prior.priceToman>0&&x.priceToman!==null?Number(((x.priceToman/prior.priceToman-1)*100).toFixed(4)):null;
     return {symbol:x.symbol,assetClass:x.assetClass,priceToman:x.priceToman,cumulativeVolume:x.cumulativeVolume,valueToman:x.valueToman,averageTradePriceToman:x.averageTradePriceToman,bestBidToman:x.bestBidToman,bestAskToman:x.bestAskToman,bidVolume:x.bidVolume,askVolume:x.askVolume,bidDepth:x.bidDepth,askDepth:x.askDepth,spreadPercent:x.spreadPercent,orderImbalance:x.orderImbalance,lastTradeTime:x.lastTradeTime,depthOutlier:medianDepth>0&&(x.bidDepth+x.askDepth)>medianDepth*10,deltaVolume,deltaValueToman,priceChangeSincePreviousPercent,minutesSincePrevious:minutes,counterReset:reset};
    })};
    await redisCommand(cfg,[['LPUSH',HISTORY_KEY,JSON.stringify(snapshot)],['LTRIM',HISTORY_KEY,0,HISTORY_MAX-1],['EXPIRE',HISTORY_KEY,1209600]]);
    storage.stored=true;
   }catch(e){storage.storageError=e.message;}
  }
  return res.status(200).json({
   ok:true,source:'BRSAPI',observedAt,marketType:1,totalRows:rows.length,
   matchedCount:funds.length,matchedSymbols:funds.map(x=>x.symbol),
   unitRules:{prices:'ریال خام ÷ ۱۰ = تومان؛ قیمت تومانی با اعشار حفظ شده',value:'ریال خام ÷ ۱۰ = تومان',volume:'بدون تبدیل',orderCount:'بدون تبدیل'},
   quality:{validPriceCount,validValueCount,validBookCount,bookCoveragePercent:funds.length?Number((validBookCount/funds.length*100).toFixed(1)):0,validSpreadCount,missingBidCount,missingAskCount,crossedBookCount,medianFiveLevelDepth:medianDepth,depthOutliersOver10xMedian:depthOutliers,turnoverPriceChecks:turnoverChecks},
   storage,...{normalizedSample:sample,funds}
  });
 }catch(e){return res.status(502).json({ok:false,source:'BRSAPI',error:e.name==='AbortError'?'مهلت اتصال به BrsApi تمام شد':e.message})}
 finally{clearTimeout(timer)}
}
