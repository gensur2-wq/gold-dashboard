// Read-only daily history and technical indicators for one TSETMC instrument.
// Historical endpoint: GetClosingPriceDailyList/{insCode}/{count}
const BASE = 'https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList/';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const TIMEOUT_MS = 12000;
const n = v => { const x=Number(v); return Number.isFinite(x) && x>0 ? x : null; };
function ema(values, period) {
  const out=Array(values.length).fill(null), k=2/(period+1);
  let seed=[];
  for(let i=0;i<values.length;i++) {
    if(values[i]==null) continue;
    if(seed.length<period) {
      seed.push(values[i]);
      if(seed.length===period) out[i]=seed.reduce((a,b)=>a+b,0)/period;
    } else {
      const prev=out[i-1];
      if(prev!=null) out[i]=values[i]*k+prev*(1-k);
    }
  }
  return out;
}
function rsi(values, period=14) {
  const out=Array(values.length).fill(null);
  let gains=0, losses=0;
  if(values.length<=period) return out;
  for(let i=1;i<=period;i++){const d=values[i]-values[i-1];gains+=Math.max(d,0);losses+=Math.max(-d,0);}
  let ag=gains/period, al=losses/period;
  out[period]=al===0?100:100-100/(1+ag/al);
  for(let i=period+1;i<values.length;i++){
    const d=values[i]-values[i-1]; ag=(ag*(period-1)+Math.max(d,0))/period; al=(al*(period-1)+Math.max(-d,0))/period;
    out[i]=al===0?100:100-100/(1+ag/al);
  }
  return out;
}
export default async function handler(req,res) {
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','s-maxage=60, stale-while-revalidate=120');
  if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,error:'Method not allowed'});}
  const insCode=String(req.query?.insCode||'');
  const days=Math.max(30,Math.min(250,Number.parseInt(req.query?.days||'120',10)||120));
  if(!/^\\d{10,22}$/.test(insCode)) return res.status(400).json({ok:false,error:'کد معاملاتی insCode نامعتبر است.'});
  const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),TIMEOUT_MS);
  try {
    const response=await fetch(BASE+encodeURIComponent(insCode)+'/'+days,{signal:controller.signal,headers:{'User-Agent':UA,'Accept':'application/json','Accept-Language':'fa-IR,fa;q=0.9,en;q=0.5'}});
    if(!response.ok) throw new Error('TSETMC HTTP '+response.status);
    const payload=await response.json();
    const raw=payload?.closingPriceDaily;
    if(!Array.isArray(raw)) throw new Error('ساختار تاریخچه روزانه TSETMC قابل شناسایی نیست');
    const rows=raw.map(x=>({
      date:String(x.dEven||''),
      close:n(x.pClosing),
      last:n(x.pDrCotVal),
      open:n(x.priceFirst),
      high:n(x.priceMax),
      low:n(x.priceMin),
      previous:n(x.priceYesterday),
      volume:n(x.qTotTran5J),
      trades:n(x.zTotTran),
      valueRial:n(x.qTotCap)
    })).filter(x=>/^\\d{8}$/.test(x.date)&&x.close!=null).sort((a,b)=>a.date.localeCompare(b.date));
    if(rows.length<26) return res.status(200).json({ok:true,source:'TSETMC',insCode,observedAt:new Date().toISOString(),count:rows.length,ready:false,history:rows,note:'برای محاسبه EMA و MACD حداقل ۲۶ روز معتبر لازم است.'});
    const closes=rows.map(x=>x.close), e5=ema(closes,5), e10=ema(closes,10), e20=ema(closes,20), e12=ema(closes,12), e26=ema(closes,26);
    const macd=closes.map((_,i)=>e12[i]!=null&&e26[i]!=null?e12[i]-e26[i]:null);
    const macdSignal=ema(macd,9), rsis=rsi(closes,14);
    rows.forEach((x,i)=>{
      x.ema5=e5[i];x.ema10=e10[i];x.ema20=e20[i];x.rsi14=rsis[i];
      x.macd=macd[i];x.macdSignal=macdSignal[i];x.macdHistogram=macd[i]!=null&&macdSignal[i]!=null?macd[i]-macdSignal[i]:null;
      x.valueToman=x.valueRial!=null?Math.round(x.valueRial/10):null;
      x.avgTradePrice=x.volume&&x.valueRial?Math.round(x.valueRial/x.volume/10):null;
    });
    const last=rows[rows.length-1], prev=rows[rows.length-2];
    const bullish=last.close>last.ema20&&last.ema5>last.ema10&&last.ema10>last.ema20;
    const bearish=last.close<last.ema20&&last.ema5<last.ema10&&last.ema10<last.ema20;
    const trend=bullish?'روند صعودی هم‌راستا':bearish?'روند نزولی هم‌راستا':'روند ترکیبی/خنثی';
    return res.status(200).json({ok:true,source:'TSETMC',insCode,observedAt:new Date().toISOString(),count:rows.length,ready:true,summary:{trend,rsi14:last.rsi14,macd:last.macd,macdSignal:last.macdSignal,macdHistogram:last.macdHistogram,ema5:last.ema5,ema10:last.ema10,ema20:last.ema20,lastClose:last.close,previousClose:prev?.close??null,volume:last.volume,volumeRatio:rows.length>=6&&rows[rows.length-6].volume?Number((last.volume/(rows.slice(-6,-1).reduce((s,x)=>s+(x.volume||0),0)/5)).toFixed(2)):null},history:rows,note:'اندیکاتورها بر اساس قیمت پایانی روزانه محاسبه شده‌اند. avgTradePrice میانگین تقریبی ارزش به حجم است و VWAP درون‌روزی نیست؛ خروجی صرفاً تحلیلی است و سیگنال خرید/فروش محسوب نمی‌شود.'});
  } catch(error) {
    return res.status(502).json({ok:false,source:'TSETMC',insCode,observedAt:new Date().toISOString(),error:error?.name==='AbortError'?'مهلت دریافت تاریخچه TSETMC تمام شد':(error?.message||'خطا در دریافت تاریخچه'),note:'تاریخچه ساختگی یا جایگزین تولید نشده است.'});
  } finally {clearTimeout(timer);}
}
