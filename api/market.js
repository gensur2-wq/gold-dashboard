// Read-only reference market feed. TGJU's ajax feed is unofficial and may change.
const FEED_URL = 'https://call1.tgju.org/ajax.json';
const TIMEOUT_MS = 8000;

function toman(value) {
  if (value == null) return null;
  const n = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n / 10) : null;
}

function item(current, key) {
  const x = current && current[key];
  if (!x) return null;
  return {
    price: toman(x.p),
    changePercent: x.dp == null ? null : Number(x.dp),
    high: toman(x.h),
    low: toman(x.l)
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(FEED_URL, {
      signal: controller.signal,
      headers: { 'Accept': 'application/json', 'User-Agent': 'GoldDashboard/1.0' }
    });
    if (!response.ok) throw new Error('منبع بازار پاسخ HTTP ' + response.status);
    const payload = await response.json();
    const current = payload && payload.current;
    if (!current || !current.geram18 || !current.geram18.p) {
      throw new Error('ساختار فید بازار تغییر کرده یا قیمت طلای ۱۸ عیار موجود نیست');
    }

    const data = {
      gold18: item(current, 'geram18'),
      dollar: item(current, 'price_dollar_rl'),
      coinEmami: item(current, 'sekee'),
      ounce: current.ons && current.ons.p != null ? Number(current.ons.p) : null,
      physicalGold: [
        { id: 'gold18', name: 'طلای ۱۸ عیار ۷۵۰', unit: 'گرم', quote: item(current, 'geram18') },
        { id: 'gold740', name: 'طلای ۱۸ عیار ۷۴۰', unit: 'گرم', quote: item(current, 'gold_740k') },
        { id: 'gold24', name: 'طلای ۲۴ عیار', unit: 'گرم', quote: item(current, 'geram24') },
        { id: 'mesghal', name: 'مثقال ۱۷ عیار', unit: 'مثقال', quote: item(current, 'mesghal') },
        { id: 'coinEmami', name: 'سکه تمام امامی', unit: 'عدد', quote: item(current, 'sekee') },
        { id: 'coinBahar', name: 'سکه بهار آزادی', unit: 'عدد', quote: item(current, 'sekeb') },
        { id: 'coinHalf', name: 'نیم‌سکه', unit: 'عدد', quote: item(current, 'nim') },
        { id: 'coinQuarter', name: 'ربع‌سکه', unit: 'عدد', quote: item(current, 'rob') },
        { id: 'coinGram', name: 'سکه گرمی', unit: 'عدد', quote: item(current, 'gerami') }
      ]
    };
    return res.status(200).json({
      ok: true,
      source: 'TGJU',
      sourceUrl: 'https://www.tgju.org',
      unit: 'toman',
      observedAt: new Date().toISOString(),
      sourceTimestamp: null,
      note: 'فید عمومی و غیررسمی TGJU؛ نرخ‌ها شاخص بازارند و قیمت قطعی خرید/فروش فیزیکی فروشنده نیستند. زمان مشاهده سرور است، نه زمان انتشار منبع.',
      data
    });
  } catch (error) {
    return res.status(502).json({
      ok: false,
      source: 'TGJU',
      observedAt: new Date().toISOString(),
      error: error && error.name === 'AbortError' ? 'مهلت دریافت داده به پایان رسید' : (error.message || 'خطا در دریافت داده')
    });
  } finally {
    clearTimeout(timer);
  }
}
