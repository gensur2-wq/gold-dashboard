// Temporary read-only BrsApi connectivity diagnostic. Never returns the API key.
const URL='https://api.brsapi.ir/Tsetmc/AllSymbols.php';
const TARGETS=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','no-store, max-age=0');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 const key=process.env.BRSAPI_API_KEY;
 if(!key)return res.status(503).json({ok:false,source:'BRSAPI',error:'BRSAPI_API_KEY در محیط Production پیدا نشد.'});
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),12000);
 try{
  const url=URL+'?key='+encodeURIComponent(key)+'&type=1';
  const r=await fetch(url,{signal:c.signal,headers:{Accept:'application/json','User-Agent':'GoldDashboard/1.0'}});
  const body=await r.text();
  let payload;try{payload=JSON.parse(body);}catch{return res.status(502).json({ok:false,source:'BRSAPI',httpStatus:r.status,error:'پاسخ API JSON معتبر نیست',preview:body.slice(0,160)});}
  if(!r.ok)return res.status(r.status===401||r.status===403?502:r.status).json({ok:false,source:'BRSAPI',httpStatus:r.status,error:'درخواست BrsApi ناموفق بود',providerMessage:typeof payload==='object'?(payload.message||payload.error||payload.detail||null):null});
  const rows=Array.isArray(payload)?payload:(Array.isArray(payload.data)?payload.data:(Array.isArray(payload.result)?payload.result:null));
  if(!rows)return res.status(502).json({ok:false,source:'BRSAPI',error:'ساختار پاسخ قابل شناسایی نیست',topLevelKeys:payload&&typeof payload==='object'?Object.keys(payload).slice(0,20):[]});
  const found=new Set(rows.map(x=>norm(x.l18||x.symbol||x.name)));
  const matched=TARGETS.filter(x=>found.has(norm(x)));
  return res.status(200).json({ok:true,source:'BRSAPI',observedAt:new Date().toISOString(),marketType:1,totalRows:rows.length,targetCount:TARGETS.length,matchedCount:matched.length,matchedSymbols:matched,missingSymbols:TARGETS.filter(x=>!found.has(norm(x))),sampleFields:rows[0]?Object.keys(rows[0]).slice(0,35):[],sample:rows.slice(0,2).map(x=>({symbol:x.l18||x.symbol||x.name,lastPrice:x.pl??x.pc??null,closePrice:x.pc??null,volume:x.tvol??x.qTotTran5J??null,value:x.tval??x.qTotCap??null}))});
 }catch(e){return res.status(502).json({ok:false,source:'BRSAPI',error:e.name==='AbortError'?'مهلت اتصال به BrsApi تمام شد':e.message});}
 finally{clearTimeout(timer);}
}