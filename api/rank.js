// Read-only technical ranking for a balanced shortlist of gold and silver ETFs.
// Uses live TSETMC market watch and daily closing-price history; no synthetic data.
const MARKET_URL='https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const HISTORY_URL='https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const GOLD=['عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر','آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان','آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث','درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نورامین'];
const SILVER=['نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام','پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'];
const norm=s=>String(s||'').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();
const num=v=>{const x=Number(v);return Number.isFinite(x)&&x>0?x:null;};
function ema(a,p){const k=2/(p+1);let v=null,seed=[];for(const x of a){if(seed.length<p){seed.push(x);if(seed.length===p)v=seed.reduce((s,n)=>s+n,0)/p;}else v=x*k+v*(1-k);}return v;}
function rsi(a,p=14){let g=0,l=0;for(let i=1;i<=p;i++){const d=a[i]-a[i-1];g+=Math.max(d,0);l+=Math.max(-d,0);}let ag=g/p,al=l/p;for(let i=p+1;i<a.length;i++){const d=a[i]-a[i-1];ag=(ag*(p-1)+Math.max(d,0))/p;al=(al*(p-1)+Math.max(-d,0))/p;}return al===0?100:100-100/(1+ag/al);}
async function json(url,ms=4500,attempts=3){let lastError;for(let attempt=0;attempt<attempts;attempt++){const c=new AbortController(),t=setTimeout(()=>c.abort(),ms);try{const r=await fetch(url,{signal:c.signal,headers:{'User-Agent':UA,'Accept':'application/json','Accept-Language':'fa-IR,fa;q=0.9,en;q=0.5'}});if(r.ok)return await r.json();lastError=Error('TSETMC HTTP '+r.status);if(r.status<500&&r.status!==429)throw lastError;}catch(e){lastError=e;if(e?.message?.startsWith('TSETMC HTTP ')&&!/HTTP (429|5\d\d)/.test(e.message))throw e;}finally{clearTimeout(t);}if(attempt+1<attempts)await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));}throw lastError||Error('دریافت تاریخچه ناموفق');}
async function analyse(f){
 const p=await json(HISTORY_URL+encodeURIComponent(f.insCode)+'/120');
 const raw=p?.closingPriceDaily;if(!Array.isArray(raw))throw Error('ساختار تاریخچه نامعتبر');
 let rows=raw.map(x=>({date:String(x.dEven||''),close:num(x.pClosing),volume:num(x.qTotTran5J)})).filter(x=>/^\d{8}$/.test(x.date)&&x.close).sort((a,b)=>a.date.localeCompare(b.date));
 // TSETMC may update today's daily bar intraday. Exclude its partial volume until after Tehran close.
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const part=k=>parts.find(x=>x.type===k)?.value||'00';
 const today=part('year')+part('month')+part('day'),tehranMinutes=Number(part('hour'))*60+Number(part('minute'));
 if(tehranMinutes<17*60+5)rows=rows.filter(x=>x.date!==today);
 if(rows.length<35)throw Error('تاریخچه کامل کافی نیست');
 const c=rows.map(x=>x.close),last=rows.at(-1),prev=rows.at(-2);
 const e5=ema(c.slice(-40),5),e10=ema(c.slice(-40),10),e20=ema(c.slice(-40),20);
 const e12=ema(c.slice(-60),12),e26=ema(c.slice(-60),26);
 const macd=e12-e26;
 const macdSeries=[];for(let i=25;i<c.length;i++)macdSeries.push(ema(c.slice(0,i+1),12)-ema(c.slice(0,i+1),26));
 const signal=ema(macdSeries.slice(-40),9),r=rsi(c.slice(-40));
 const v=last.volume||0,base=rows.slice(-6,-1).reduce((s,x)=>s+(x.volume||0),0)/5,vr=base>0?v/base:null;
 const up=last.close>e20&&e5>e10&&e10>e20,down=last.close<e20&&e5<e10&&e10<e20;
 let score=0, reasons=[];
 if(up){score+=30;reasons.push('آرایش صعودی EMA');}else if(!down){score+=12;reasons.push('روند ترکیبی');}else reasons.push('آرایش نزولی EMA');
 if(r>=45&&r<=65){score+=20;reasons.push('RSI متعادل');}else if(r>=35&&r<45){score+=12;reasons.push('RSI رو به بهبود');}else if(r>65&&r<=72){score+=8;reasons.push('RSI نسبتاً بالا');}else if(r>72){score-=5;reasons.push('احتمال اشباع خرید');}
 if(macd>signal){score+=15;reasons.push('MACD بالای خط سیگنال');}
 if(vr!=null){if(vr>=1.2){score+=15;reasons.push('حجم بالاتر از میانگین');}else if(vr>=.9){score+=8;reasons.push('حجم نزدیک میانگین');}else{score+=2;reasons.push('حجم ضعیف');}}
 const change=prev?.close?((last.close/prev.close)-1)*100:null;
 if(change!=null&&change>0&&change<=2){score+=10;reasons.push('بازده روزانه مثبت و کنترل‌شده');}else if(change!=null&&change>4){score-=8;reasons.push('جهش روزانه؛ ریسک تعقیب قیمت');}
 return {...f,score:Math.max(0,Math.min(100,score)),trend:up?'صعودی':down?'نزولی':'ترکیبی',rsi14:Number(r.toFixed(1)),macdPositive:macd>signal,volumeRatio:vr==null?null:Number(vr.toFixed(2)),changePercent:change==null?null:Number(change.toFixed(2)),lastClose:last.close,historyCount:rows.length,reasons};
}
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','s-maxage=180, stale-while-revalidate=300');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
 try{
  const p=await json(MARKET_URL,4000),all=p?.marketwatch||p?.marketWatch||p?.data;
  if(!Array.isArray(all))throw Error('ساختار فید بازار قابل شناسایی نیست');
  const wanted=new Set([...GOLD,...SILVER].map(norm));
  const matched=all.filter(x=>wanted.has(norm(x.lva))&&x.insCode).map(x=>{
   const book=Array.isArray(x.blDs)?x.blDs.slice().sort((a,b)=>(Number(a.n)||0)-(Number(b.n)||0)):[];
   const bids=book.filter(z=>num(z.pmd)&&num(z.qmd)),asks=book.filter(z=>num(z.pmo)&&num(z.qmo));
   const bid=bids[0]||null,ask=asks[0]||null;
   const bidDepth=book.reduce((s,z)=>s+(num(z.qmd)||0),0),askDepth=book.reduce((s,z)=>s+(num(z.qmo)||0),0),depth=bidDepth+askDepth;
   const bidT=bid?Number(bid.pmd)/10:null,askT=ask?Number(ask.pmo)/10:null;
   const spread=bidT>0&&askT>0&&askT>=bidT?((askT-bidT)/((askT+bidT)/2))*100:null;
   return {symbol:x.lva,assetClass:SILVER.some(s=>norm(s)===norm(x.lva))?'نقره':'طلا',insCode:String(x.insCode),valueToman:num(x.qtc)?Math.round(Number(x.qtc)/10):0,priceToman:num(x.pdv)?Math.round(Number(x.pdv)/10):(num(x.pcl)?Math.round(Number(x.pcl)/10):null),bestBidToman:bidT,bestAskToman:askT,bidVolume:bid?num(bid.qmd):null,askVolume:ask?num(ask.qmo):null,spreadPercent:spread==null?null:Number(spread.toFixed(3)),bidDepth,askDepth,orderImbalance:depth?Number(((bidDepth-askDepth)/depth*100).toFixed(1)):null};
  });
  // Reserve equal ranking capacity for gold and silver so high-turnover gold funds cannot crowd silver out.
  const funds=[
   ...matched.filter(x=>x.assetClass==='طلا').sort((a,b)=>b.valueToman-a.valueToman).slice(0,5),
   ...matched.filter(x=>x.assetClass==='نقره').sort((a,b)=>b.valueToman-a.valueToman).slice(0,5)
  ].sort((a,b)=>b.valueToman-a.valueToman);
  const groups=await Promise.all(Array.from({length:Math.ceil(funds.length/5)},(_,g)=>Promise.allSettled(funds.slice(g*5,g*5+5).map(analyse))));
  const results=[];for(let g=0;g<groups.length;g++){for(let j=0;j<groups[g].length;j++){const x=groups[g][j],f=funds[g*5+j];if(x.status==='fulfilled')results.push(x.value);else results.push({...f,error:x.reason?.message||'دریافت تاریخچه ناموفق'});}}
  const ranked=results.filter(x=>x.score!=null).sort((a,b)=>b.score-a.score).map((x,i)=>{
   const spread=x.spreadPercent,imb=x.orderImbalance,liquid=spread!=null&&spread<=0.20,bookSupport=imb!=null&&imb>=10;
   const watchStatus=x.trend==='صعودی'&&liquid&&bookSupport&&x.volumeRatio!=null&&x.volumeRatio>=1.2?'رصد اولویت‌دار':x.trend==='صعودی'&&spread!=null&&spread<=0.40?'رصد':'صبر';
   return {...x,rank:i+1,watchStatus};
  });
  const focus=ranked.filter(x=>['رزترنج','تابش','آتش'].includes(norm(x.symbol))).sort((a,b)=>['رزترنج','تابش','آتش'].indexOf(norm(a.symbol))-['رزترنج','تابش','آتش'].indexOf(norm(b.symbol)));
  return res.status(200).json({ok:true,source:'TSETMC',observedAt:new Date().toISOString(),requested:funds.length,analysed:ranked.length,failed:results.length-ranked.length,focus,ranking:ranked,errors:results.filter(x=>x.error).map(x=>({symbol:x.symbol,error:x.error})),note:'رتبه‌بندی حداکثر ۵ صندوق طلا و ۵ صندوق نقره با بیشترین ارزش معامله در هر گروه؛ شاخص‌های روزانه فقط از کندل‌های کامل‌شده محاسبه می‌شوند تا حجم ناقص روز جاری با روزهای کامل مقایسه نشود. snapshot دفتر سفارش لحظه‌ای است؛ watchStatus فقط اولویت رصد است و توصیه خرید یا فروش نیست.'});
 }catch(e){return res.status(502).json({ok:false,source:'TSETMC',observedAt:new Date().toISOString(),error:e.message||'خطا در تحلیل صندوق‌ها'});}
}
