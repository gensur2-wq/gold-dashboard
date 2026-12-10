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

    // Talasanj public test endpoint: no API key required (30 requests/day/IP).
    // This dashboard only needs a few manual checks per day; keep the key out of the request.
    let physicalGold = [];
    let talasanjStatus = 'not_checked';
    const tc = new AbortController();
    const tt = setTimeout(() => tc.abort(), 5000);
    try {
      const tr = await fetch('https://talasanj.info/api/v1/prices', {
        signal: tc.signal,
        headers: {
          'X-Client-Name': 'Gold Dashboard',
          'X-Client-Url': 'https://gold-dashboard-lemon.vercel.app',
          'Accept': 'application/json'
        }
      });
      const tp = await tr.json();
      if (!tr.ok) {
        const code = tp?.error?.code || 'http_error';
        throw new Error('Talasanj HTTP ' + tr.status + ': ' + code);
      }
      const mz = tp?.prices?.mazaneh;
      if (mz?.price && Number(mz.price) > 0) {
        physicalGold = [{
          label: 'مظنه آب‌شده (مثقال)',
          price: Number(mz.price),
          unit: tp.unit || 'toman',
          source: 'Talasanj',
          observedAt: tp.updated_at || null
        }];
        talasanjStatus = 'ok';
      } else {
        throw new Error('missing_mazaneh_price');
      }
    } catch (e) {
      talasanjStatus = e.name === 'AbortError' ? 'timeout' : (e.message || 'error');
    } finally {
      clearTimeout(tt);
    }

    const data = {
      gold18: item(current, 'geram18'),
      dollar: item(current, 'price_dollar_rl'),
      coinEmami: item(current, 'sekee'),
      ounce: current.ons && current.ons.p != null ? Number(current.ons.p) : null,
      physicalGold
    };
    return res.status(200).json({
      ok: true,
      source: 'TGJU',
      sourceUrl: 'https://www.tgju.org',
      unit: 'toman',
      observedAt: new Date().toISOString(),
      sourceTimestamp: null,
      note: 'فید مرجع TGJU فعال است. وضعیت دریافت مظنه آب‌شده از API طلاسنج: ' + talasanjStatus + '؛ منبع قیمت‌ها از طلاسنج.',
      data
    });;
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
