// Live gold-ETF watchlist from TSETMC public market-watch feed.
// This endpoint is read-only. TSETMC is unofficial/public and may restrict requests from foreign server regions.
const FEED_URL = 'https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&showTraded=false&withBestLimits=true&hEven=0&RefID=0';
const TIMEOUT_MS = 12000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// Curated symbol universe; normalized matching handles Arabic/Persian ي/ی and ك/ک and spaces.
const GOLD_SYMBOLS = [
  'عیار','رزترنج','تابش','طلا','کهربا','مثقال','ریتون','جواهر','گنج','گوهر',
  'آتش','زرگر','زر','نفیس','زرفام','امرالد','گلدا','جامطلا','لیان','درخشان',
  'آلتون','زروان','ناب','زمرد','رزگلد','مهرگلد','قیراط','همیان','میراث',
  'درنا','گلدیس','نگینفارس','دفینه','قلکگلد','زریران','زرین','نورامین'
];
const SILVER_SYMBOLS = [
  'نقران','نقرابی','سیمین','سیلور','نقرین','نقرسا','یاس','نقراط','نقرفام',
  'پلاتا','سیگلو','سیلوا','نقرآمد','آرژان','نقراتی','نقرا','سیان'
];
function norm(s) {
  return String(s || '').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\s‌_-]/g,'').trim();
}
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function toman(v) {
  const n = num(v);
  return n != null && n > 0 ? Math.round(n / 10) : null;
}
function pct(price, yesterday) {
  return price != null && yesterday > 0 ? Number(((price / yesterday - 1) * 100).toFixed(2)) : null;
}
function shape(row) {
  const book = Array.isArray(row.blDs) ? row.blDs : [];
  const levels = book.slice().sort((a,b)=>(a.n||0)-(b.n||0));
  const bidVolume = levels.reduce((s,x)=>s+(num(x.qmd)||0),0);
  const askVolume = levels.reduce((s,x)=>s+(num(x.qmo)||0),0);
  const totalDepth = bidVolume + askVolume;
  const last = toman(row.pdv);
  const close = toman(row.pcl);
  const nav = toman(row.pRedTran);
  const bid = levels.find(x=>num(x.pmd)>0);
  const ask = levels.find(x=>num(x.pmo)>0);
  return {
    symbol: row.lva || '',
    name: row.lvc || '',
    insCode: row.insCode ? String(row.insCode) : null,
    lastPrice: last,
    closePrice: close,
    changePercent: pct(num(row.pdv), num(row.py)),
    closeChangePercent: pct(num(row.pcl), num(row.py)),
    volume: num(row.qtj),
    valueToman: num(row.qtc) != null ? Math.round(Number(row.qtc)/10) : null,
    trades: num(row.ztt),
    navToman: nav,
    navTimestampKnown: false,
    premiumPercent: null,
    bestBid: bid ? {price:toman(bid.pmd), volume:num(bid.qmd), orders:num(bid.zmd)} : null,
    bestAsk: ask ? {price:toman(ask.pmo), volume:num(ask.qmo), orders:num(ask.zmo)} : null,
    bidDepth: bidVolume,
    askDepth: askVolume,
    orderImbalance: totalDepth ? Number(((bidVolume-askVolume)/totalDepth*100).toFixed(1)) : null,
    lastTradeTime: row.hEven == null ? null : String(row.hEven).padStart(6,'0'),
    source: 'TSETMC'
  };
}
export default async function handler(req,res) {
  res.setHeader('Cache-Control','s-maxage=8, stale-while-revalidate=12');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.setHeader('Allow','GET');
    return res.status(405).json({ok:false,error:'Method not allowed'});
  }
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),TIMEOUT_MS);
  try {
    const response = await fetch(FEED_URL,{signal:controller.signal,headers:{'User-Agent':UA,'Accept':'application/json, text/plain, */*','Accept-Language':'fa-IR,fa;q=0.9,en;q=0.5'}});
    if (!response.ok) throw new Error('TSETMC HTTP '+response.status+'؛ ممکن است دسترسی سرور خارجی محدود باشد');
    const payload = await response.json();
    const rows = payload && (payload.marketwatch || payload.marketWatch || payload.data);
    if (!Array.isArray(rows)) throw new Error('ساختار فید بازار قابل شناسایی نیست');
    const goldWanted = new Set(GOLD_SYMBOLS.map(norm));
    const silverWanted = new Set(SILVER_SYMBOLS.map(norm));
    const funds = rows.filter(x=>goldWanted.has(norm(x.lva)) || silverWanted.has(norm(x.lva))).map(row=>{
      const item=shape(row);
      item.assetClass=silverWanted.has(norm(row.lva))?'نقره':'طلا';
      return item;
    });
    return res.status(200).json({
      ok:true, source:'TSETMC', sourceUrl:FEED_URL, observedAt:new Date().toISOString(),
      count:funds.length, universeSize:GOLD_SYMBOLS.length+SILVER_SYMBOLS.length,
      goldUniverseSize:GOLD_SYMBOLS.length, silverUniverseSize:SILVER_SYMBOLS.length, funds,
      note:'قیمت‌ها و NAV از فید بازار به ریال دریافت و به تومان تبدیل شده‌اند. زمان انتشار NAV در این فید در دسترس نیست؛ بنابراین حباب محاسبه نمی‌شود. فهرست مرجع تلفیقی شامل 37 صندوق طلا و 17 صندوق نقره است؛ نمادهای غایب از فید ممکن است متوقف، خارج از فید یا نیازمند به‌روزرسانی فهرست باشند.'
    });
  } catch(error) {
    return res.status(502).json({
      ok:false, source:'TSETMC', observedAt:new Date().toISOString(),
      error:error && error.name==='AbortError'?'مهلت اتصال به TSETMC تمام شد':(error.message||'خطا در دریافت داده'),
      note:'هیچ قیمت نمونه‌ای جایگزین داده زنده نشده است.'
    });
  } finally { clearTimeout(timer); }
}
