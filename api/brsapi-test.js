// Read-only BrsApi diagnostics and normalized quote preview. Never returns the API key.
const URL='https://api.brsapi.ir/Tsetmc/AllSymbols.php';
const TARGETS=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const SILVER=new Set(['نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان']);
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\\s‌_-]/g,'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
const toman=v=>{const n=num(v);return n===null?null:Math.round(n/10);};
function normalizeRow(x){
 const symbol=x.l18||x.symbol||x.name||'';
 const bestBid=num(x.pd1),bestAsk=num(x.po1),bidVolume=num(x.qd1),askVolume=num(x.qo1);
 const spread=bestBid&&bestAsk&&bestAsk>=bestBid?((bestAsk-bestBid)/((bestAsk+bestBid)/2))*100:null;
 const bidDepth=Array.from({length:5},(_,i)=>num(x['qd'+(i+1)])||0).reduce((a,b)=>a+b,0);
 const askDepth=Array.from({length:5},(_,i)=>num(x['qo'+(i+1)])||0).reduce((a,b)=>a+b,0);
 const depth=bidDepth+askDepth;
 const orderBook=Array.from({length:5},(_,i)=>({
  level:i+1,bidPriceToman:toman(x['pd'+(i+1)]),bidVolume:num(x['qd'+(i+1)]),
  bidOrders:num(x['zd'+(i+1)]),askPriceToman:toman(x['po'+(i+1)]),
  askVolume:num(x['qo'+(i+1)]),askOrders:num(x['zo'+(i+1)])
 }));
 return {
  symbol,assetClass:SILVER.has(norm(symbol))?'نقره':'طلا',isin:x.isin||null,
  priceToman:toman(x.pl),closePriceToman:toman(x.pc),prevCloseToman:toman(x.py),
  priceChangePercent:x.plp==null||x.plp===''?null:(Number.isFinite(Number(x.plp))?Number(x.plp):null),
  cumulativeVolume:num(x.tvol),valueToman:toman(x.tval),
  bestBidToman:toman(bestBid),bidVolume,bestAskToman:toman(bestAsk),askVolume,
  spreadPercent:spread===null?null:Number(spread.toFixed(4)),
  bidDepth,askDepth,orderImbalance:depth?Number(((bidDepth-askDepth)/depth*100).toFixed(2)):null,
  orderBook,lastTradeTime:x.time||null
 };
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, max-age=0');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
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
  const validPriceCount=funds.filter(x=>x.priceToman!==null).length;
  const validBookCount=funds.filter(x=>x.bestBidToman!==null&&x.bestAskToman!==null).length;
  const validValueCount=funds.filter(x=>x.valueToman!==null).length;
  return res.status(200).json({
   ok:true,source:'BRSAPI',observedAt:new Date().toISOString(),marketType:1,totalRows:rows.length,
   matchedCount:funds.length,matchedSymbols:funds.map(x=>x.symbol),
   unitRules:{prices:'ریال خام ÷ ۱۰ = تومان',value:'ریال خام ÷ ۱۰ = تومان',volume:'بدون تبدیل',orderCount:'بدون تبدیل'},
   quality:{validPriceCount,validValueCount,validBookCount,bookCoveragePercent:funds.length?Number((validBookCount/funds.length*100).toFixed(1)):0},
   normalizedSample:sample,preview:funds
  });
 }catch(e){return res.status(502).json({ok:false,source:'BRSAPI',error:e.name==='AbortError'?'مهلت اتصال به BrsApi تمام شد':e.message})}
 finally{clearTimeout(timer)}
}
