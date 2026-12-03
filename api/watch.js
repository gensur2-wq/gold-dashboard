// 10-second live snapshots for the configured gold and silver ETF universe.
// 5m/15m candles are built in the browser from these real snapshots while the dashboard is open.
const FEED_URL='https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();
const GOLD_TARGETS=new Set([
 'عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر',
 'آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان',
 'آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث',
 'درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نورامین'
].map(norm));
const SILVER_TARGETS=new Set([
 'نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام',
 'پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'
].map(norm));
const n=v=>{const x=Number(v);return Number.isFinite(x)&&x>0?x:null;};
const toman=v=>{const x=n(v);return x==null?null:Number((x/10).toFixed(1));};
function shape(x){
 const levels=Array.isArray(x.blDs)?x.blDs.slice().sort((a,b)=>(Number(a.n)||0)-(Number(b.n)||0)):[];
 const bids=levels.filter(z=>n(z.pmd)&&n(z.qmd)),asks=levels.filter(z=>n(z.pmo)&&n(z.qmo));
 const bid=bids[0]||null,ask=asks[0]||null;
 const bidDepth=levels.reduce((s,z)=>s+(n(z.qmd)||0),0),askDepth=levels.reduce((s,z)=>s+(n(z.qmo)||0),0),depth=bidDepth+askDepth;
 const bp=toman(bid?.pmd),ap=toman(ask?.pmo);
 const spread=bp!=null&&ap!=null&&ap>=bp?((ap-bp)/((ap+bp)/2))*100:null;
 return {symbol:x.lva||'',assetClass:SILVER_TARGETS.has(norm(x.lva))?'نقره':'طلا',insCode:String(x.insCode||''),priceToman:toman(x.pdv),priceSource:x.pdv!=null?'last-trade':null,cumulativeVolume:(x.qtj!=null&&Number.isFinite(Number(x.qtj))&&Number(x.qtj)>=0?Number(x.qtj):null),valueToman:n(x.qtc)==null?null:Number((Number(x.qtc)/10).toFixed(0)),bestBidToman:bp,bestAskToman:ap,bidVolume:bid?n(bid.qmd):null,askVolume:ask?n(ask.qmo):null,spreadPercent:spread==null?null:Number(spread.toFixed(4)),bidDepth,askDepth,orderImbalance:depth?Number(((bidDepth-askDepth)/depth*100).toFixed(1)):null,lastTradeTime:x.hEven==null?null:String(x.hEven).padStart(6,'0')};
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
 res.setHeader('CDN-Cache-Control','no-store');
 res.setHeader('Vercel-CDN-Cache-Control','no-store');
 res.setHeader('Pragma','no-cache');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),8000);
 try{
  const r=await fetch(FEED_URL,{signal:c.signal,headers:{'User-Agent':UA,'Accept':'application/json','Accept-Language':'fa-IR,fa;q=0.9,en;q=0.5'}});
  if(!r.ok)throw Error('TSETMC HTTP '+r.status);
  const p=await r.json(),rows=p?.marketwatch||p?.marketWatch||p?.data;
  if(!Array.isArray(rows))throw Error('ساختار فید بازار قابل شناسایی نیست');
  const funds=rows.filter(x=>(GOLD_TARGETS.has(norm(x.lva))||SILVER_TARGETS.has(norm(x.lva)))&&x.insCode).map(shape);
  return res.status(200).json({ok:true,source:'TSETMC',observedAt:new Date().toISOString(),intervalSeconds:10,count:funds.length,universeSize:GOLD_TARGETS.size+SILVER_TARGETS.size,goldCount:GOLD_TARGETS.size,silverCount:SILVER_TARGETS.size,funds,note:'هر ۱۰ ثانیه snapshot واقعی دفتر سفارش و قیمت دریافت می‌شود. کندل‌های ۵ و ۱۵ دقیقه‌ای فقط از زمان بازبودن داشبورد و با انباشت نمونه‌ها ساخته می‌شوند.'});
 }catch(e){return res.status(502).json({ok:false,source:'TSETMC',observedAt:new Date().toISOString(),error:e.name==='AbortError'?'مهلت اتصال به TSETMC تمام شد':(e.message||'خطا در دریافت داده')});}
 finally{clearTimeout(timer);}
}
