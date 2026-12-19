// Fund list powered by Fundai. NAV is intentionally null because the feed does not provide a verified timestamped NAV.
const URL='https://fundai.ir/api/data/v1/market/watch/';
const GOLD=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین'];
const SILVER=['نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();
const num=v=>{const n=Number(v);return Number.isFinite(n)&&n>0?n:null;};
const toman=v=>{const n=num(v);return n==null?null:Math.round(n/10);};
async function get(url,key){const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);try{const r=await fetch(url,{signal:c.signal,headers:{Authorization:'Bearer '+key,Accept:'application/json','User-Agent':'GoldDashboard/1.0'}});const p=await r.json().catch(()=>({}));if(!r.ok)throw Error('Fundai HTTP '+r.status+': '+(p.detail||p.error||'خطای منبع'));return p;}finally{clearTimeout(t);}}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const key=process.env.FUNDAI_API_KEY;if(!key)return res.status(503).json({ok:false,source:'FUNDAI',error:'FUNDAI_API_KEY در محیط سرور تنظیم نشده است.'});
 try{
  const symbols=[...GOLD,...SILVER],batches=[symbols.slice(0,50),symbols.slice(50)];
  const payloads=await Promise.all(batches.map(batch=>get(URL+'?symbols='+encodeURIComponent(batch.join(',')),key)));
  const raw=payloads.flatMap(p=>Array.isArray(p.data)?p.data:[]),wanted=new Set(symbols.map(norm));
  const funds=raw.filter(x=>wanted.has(norm(x.symbol||x.name))).map(x=>{
   const symbol=x.symbol||x.name||'',bid=toman(x.best_bid_rial),ask=toman(x.best_ask_rial);
   const bv=num(x.best_bid_volume),av=num(x.best_ask_volume),depth=(num(x.bid_value_rial)||0)+(num(x.ask_value_rial)||0);
   return {symbol,assetClass:SILVER.some(s=>norm(s)===norm(symbol))?'نقره':'طلا',name:x.name||symbol,insCode:x.slug||null,lastPrice:toman(x.last_price_rial)||toman(x.close_price_rial),closePrice:toman(x.close_price_rial),changePercent:null,volume:num(x.volume),valueToman:toman(x.value_rial),trades:null,navToman:null,navTimestampKnown:false,premiumPercent:null,bestBid:bid?{price:bid,volume:bv,orders:null}:null,bestAsk:ask?{price:ask,volume:av,orders:null}:null,bidDepth:num(x.bid_value_rial)||0,askDepth:num(x.ask_value_rial)||0,orderImbalance:depth?Number((((num(x.bid_value_rial)||0)-(num(x.ask_value_rial)||0))/depth*100).toFixed(1)):null,lastTradeTime:x.changed_at_jalali_time||x.changed_at||null,source:'Fundai',stale:!!x.stale};
  });
  const found=new Set(funds.map(x=>norm(x.symbol))),missing=symbols.filter(s=>!found.has(norm(s)));
  const meta=payloads.map(x=>x.meta||{});
  return res.status(200).json({ok:true,source:'FUNDAI',observedAt:new Date().toISOString(),sourceUpdatedAt:meta.map(x=>x.updated_at).filter(Boolean).sort().at(-1)||null,count:funds.length,universeSize:symbols.length,goldUniverseSize:GOLD.length,silverUniverseSize:SILVER.length,missingSymbols:missing,funds,note:'قیمت، حجم و دفتر سفارش از فوندای دریافت می‌شود. NAV و حباب به‌دلیل نبود NAV معتبر و زمان‌دار عمداً نمایش داده نمی‌شوند.'});
 }catch(e){return res.status(502).json({ok:false,source:'FUNDAI',observedAt:new Date().toISOString(),error:e.name==='AbortError'?'مهلت اتصال به فوندای تمام شد':e.message});}
}