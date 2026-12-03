// Read-only reference market feed. TGJU's ajax feed is unofficial and may change.
const FEED_URL = 'https://call1.tgju.org/ajax.json';
const TIMEOUT_MS = 8000;
const TALASANJ_URL = 'https://talasanj.info/api/v1/prices';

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

    let meltedQuote = null;
    let meltedUpdatedAt = null;
    let meltedSource = null;
    if (process.env.TALASANJ_KEY) {
      const c2 = new AbortController();
      const t2 = setTimeout(() => c2.abort(), TIMEOUT_MS);
      try {
        const talasanjKey = String(process.env.TALASANJ_KEY || '').trim();
        const mr = await fetch(TALASANJ_URL, {
          signal: c2.signal,
          headers: {
            'Accept': 'application/json',
            'Authorization': 'Bearer ' + talasanjKey,
            'X-API-Key': talasanjKey,
            'X-Client-Name': 'GoldDashboard',
            'X-Client-Url': 'https://gold-dashboard-lemon.vercel.app/'
          }
        });
        if (!mr.ok) {
          const errorText = await mr.text();
          let detail = '';
          try {
            const parsed = JSON.parse(errorText);
            const e = parsed && parsed.error;
            detail = e ? [e.code, e.message_fa || e.message].filter(Boolean).join(': ') : (parsed.message || '');
          } catch (_) { detail = errorText.slice(0, 240); }
          throw new Error('Talasanj HTTP ' + mr.status + (detail ? ' — ' + detail : ''));
        }
        const mp = await mr.json();
        const q = mp && mp.prices && mp.prices.mazaneh;
        if (!q || !(Number(q.price) > 0)) throw new Error('مظنه آب‌شده در پاسخ طلاسنج موجود نیست');
        meltedQuote = {
          price: Number(q.price),
          changePercent: q.change_pct == null ? null : Number(q.change_pct),
          high: q.day_high == null ? null : Number(q.day_high),
          low: q.day_low == null ? null : Number(q.day_low),
          unit: 'toman_per_mesghal',
          name: q.name_fa || 'مظنه آب‌شده هر مثقال'
        };
        meltedUpdatedAt = q.updated_at || mp.updated_at || null;
        meltedSource = 'Talasanj';
      } catch (e) {
        meltedSource = 'Talasanj unavailable: ' + (e.message || 'خطا');
      } finally {
        clearTimeout(t2);
      }
    }

    const data = {
      gold18: item(current, 'geram18'),
      dollar: item(current, 'price_dollar_rl'),
      coinEmami: item(current, 'sekee'),
      ounce: current.ons && current.ons.p != null ? Number(current.ons.p) : null,
      physicalGold: meltedQuote ? [
        { id: 'meltedGold', name: 'مظنه طلای آب‌شده', unit: 'مثقال', quote: meltedQuote, source: meltedSource, updatedAt: meltedUpdatedAt }
      ] : []
    };
    return res.status(200).json({
      ok: true,
      source: 'TGJU + Talasanj',
      sourceUrl: 'https://www.tgju.org',
      unit: 'toman',
      observedAt: new Date().toISOString(),
      sourceTimestamp: null,
      note: meltedQuote ? 'مظنه آب‌شده از طلاسنج و بر حسب تومان/مثقال است؛ این نرخ مرجع بازار است، نه پیشنهاد خرید یا بازخرید فروشنده شما. سایر شاخص‌ها از TGJU هستند.' : (!process.env.TALASANJ_KEY ? 'فید عمومی TGJU فعال است. برای دریافت مظنه مستقیم آب‌شده، کلید API در متغیر محیطی TALASANJ_KEY در Vercel لازم است.' : 'فید TGJU فعال است؛ دریافت مظنه طلاسنج ناموفق بود. جزئیات خطا در meltedSource آمده است.') ,
      meltedSource,
      meltedUpdatedAt,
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
