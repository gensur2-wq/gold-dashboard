// Read-only BrsApi diagnostics. Never returns the API key.
const URL='https://api.brsapi.ir/Tsetmc/AllSymbols.php';
const TARGETS=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\\s‌_-]/g,'').trim();
const PICK=['l18','pl','pc','pcc','plc','plp','pmin','pmax','tmin','tmax','py','pf','tno','tvol','tval','time','isin','id','zd1','zd2','zd3','zd4','zd5','qd1','qd2','qd3','qd4','qd5','pd1','pd2','pd3','pd4','pd5','zo1','zo2','zo3','zo4','zo5','qo1','qo2','qo3','qo4','qo5','po1','po2','po3','po4','po5'];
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
  const found=new Set(rows.map(x=>norm(x.l18||x.symbol||x.name)));
  const matched=TARGETS.filter(x=>found.has(norm(x)));
  const focus=rows.find(x=>norm(x.l18||x.symbol||x.name)===norm('عیار'))||rows.find(x=>TARGETS.some(t=>norm(t)===norm(x.l18||x.symbol||x.name)));
  const raw={};if(focus)for(const k of PICK)if(focus[k]!==undefined)raw[k]=focus[k];
  return res.status(200).json({ok:true,source:'BRSAPI',observedAt:new Date().toISOString(),marketType:1,totalRows:rows.length,targetCount:TARGETS.length,matchedCount:matched.length,matchedSymbols:matched,missingSymbols:TARGETS.filter(x=>!found.has(norm(x))),rawFieldCount:focus?Object.keys(focus).length:0,rawSampleSymbol:focus?.l18||null,rawSample:raw,unitCheck:'واحد قیمت و حجم هنوز از روی داده خام قطعی نشده؛ مقادیر خام بدون تبدیل نمایش داده شده‌اند.'});
 }catch(e){return res.status(502).json({ok:false,source:'BRSAPI',error:e.name==='AbortError'?'مهلت اتصال به BrsApi تمام شد':e.message})}
 finally{clearTimeout(timer)}
}