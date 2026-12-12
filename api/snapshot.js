// Durable market snapshots for 5/15-minute signal windows.
// Configure KV_REST_API_URL and KV_REST_API_TOKEN in Vercel (Upstash Redis REST).
const KEY='gold-dashboard:watch:snapshots:v1';
const MAX=180;
function redisConfig(){
 const url=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;
 const token=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
 return url&&token?{url:url.replace(/\/$/,''),token}:null;
}
async function command(cfg,commands){
 const r=await fetch(cfg.url+'/pipeline',{method:'POST',headers:{Authorization:'Bearer '+cfg.token,'Content-Type':'application/json'},body:JSON.stringify(commands)});
 if(!r.ok)throw new Error('KV HTTP '+r.status);
 const out=await r.json();
 const bad=Array.isArray(out)&&out.find(x=>x.error);
 if(bad)throw new Error(bad.error);
 return out;
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const cfg=redisConfig();
 if(!cfg)return res.status(503).json({ok:false,storageReady:false,error:'ذخیره‌ساز سرور متصل نیست؛ KV_REST_API_URL و KV_REST_API_TOKEN لازم است.'});
 try{
  if(req.method==='POST'){
   const d=req.body||{};
   const ts=Date.parse(d.observedAt||'');
   if(!Array.isArray(d.funds)||d.funds.length<1||d.funds.length>60||!Number.isFinite(ts)||Math.abs(Date.now()-ts)>5*60*1000)
    return res.status(400).json({ok:false,error:'Snapshot نامعتبر یا قدیمی است.'});
   const clean={observedAt:new Date(ts).toISOString(),source:String(d.source||'TSETMC'),funds:d.funds.map(x=>({
    symbol:String(x.symbol||'').slice(0,40),assetClass:String(x.assetClass||'').slice(0,12),
    priceToman:Number(x.priceToman)||null,cumulativeVolume:Number(x.cumulativeVolume)||null,
    spreadPercent:Number.isFinite(Number(x.spreadPercent))?Number(x.spreadPercent):null,
    orderImbalance:Number.isFinite(Number(x.orderImbalance))?Number(x.orderImbalance):null
   })).filter(x=>x.symbol)};
   const encoded=JSON.stringify(clean);
   const out=await command(cfg,[['LPUSH',KEY,encoded],['LTRIM',KEY,0,MAX-1],['EXPIRE',KEY,86400]]);
   return res.status(200).json({ok:true,storageReady:true,stored:true,observedAt:clean.observedAt,retained:MAX});
  }
  const limit=Math.max(1,Math.min(MAX,Number.parseInt(req.query?.limit||String(MAX),10)||MAX));
  const out=await command(cfg,[['LRANGE',KEY,0,limit-1]]);
  const history=(out?.[0]?.result||[]).map(x=>{try{return JSON.parse(x)}catch(_){return null}}).filter(Boolean);
  return res.status(200).json({ok:true,storageReady:true,count:history.length,history});
 }catch(e){return res.status(502).json({ok:false,storageReady:true,error:e?.message||'خطای ذخیره‌سازی تاریخچه'});}
}
