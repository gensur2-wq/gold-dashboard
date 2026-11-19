// نمونه اولیه؛ آدرس‌ها و ساختار پاسخ‌ها باید با دسترسی واقعی آزمایش و در صورت نیاز اصلاح شوند.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const out = { talasanj: null, tgju: null, warning: 'اتصال منابع هنوز اعتبارسنجی نشده است' };
  try {
    const r = await fetch('https://talasanj.info/api/v1/prices');
    if (r.ok) {
      const j = await r.json();
      const raw = j?.prices?.gram18?.price;
      if (raw != null) out.talasanj = Number(String(raw).replace(/[^0-9.]/g, ''));
    }
  } catch (_) {}
  try {
    const r = await fetch('https://call1.tgju.org/ajax.json');
    if (r.ok) {
      const j = await r.json();
      const raw = j?.current?.geram18?.p ?? j?.current?.geram18?.price;
      if (raw != null) out.tgju = Number(String(raw).replace(/[^0-9.]/g, '')) / 10;
    }
  } catch (_) {}
  if (out.talasanj != null || out.tgju != null) out.warning = 'ممکن است یکی از منابع در دسترس نباشد؛ صحت نرخ‌ها را بررسی کنید';
  res.status(200).json(out);
}
