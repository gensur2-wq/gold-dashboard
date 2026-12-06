#!/usr/bin/env node
// Read-only deployment smoke test. Run: node scripts/smoke.mjs [base-url]
// Optional: SMOKE_MAX_AGE_SECONDS=900 node scripts/smoke.mjs
import assert from 'node:assert/strict';

const rawBase = process.argv[2] || process.env.BASE_URL || 'https://gold-dashboard-lemon.vercel.app';
const base = rawBase.endsWith('/') ? rawBase.slice(0, -1) : rawBase;
const maxAge = Number(process.env.SMOKE_MAX_AGE_SECONDS || 900);
const routes = ['/api/market', '/api/funds', '/api/watch', '/api/rank'];
const report = [];
const warnings = [];

async function getJson(path) {
  const url = base + path;
  const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  assert.equal(response.status, 200, path + ' HTTP ' + response.status);
  const body = await response.json();
  assert.equal(body?.ok, true, path + ' returned ok=false: ' + (body?.error || 'unknown error'));
  const observed = Date.parse(body.observedAt || '');
  assert.ok(Number.isFinite(observed), path + ' missing/invalid observedAt');
  const age = (Date.now() - observed) / 1000;
  assert.ok(age >= -60 && age <= maxAge, path + ' timestamp age ' + Math.round(age) + 's exceeds limit ' + maxAge + 's');
  return { body, age };
}

function checkBook(rows, path) {
  let checked = 0;
  for (const row of rows) {
    const bid = Number(row.bestBidToman ?? row.bestBid?.price);
    const ask = Number(row.bestAskToman ?? row.bestAsk?.price);
    if (Number.isFinite(bid) && bid > 0 && Number.isFinite(ask) && ask > 0) {
      checked++;
      if (bid > ask) warnings.push(path + ': crossed book for ' + (row.symbol || '?') + ' (bid > ask)');
    }
  }
  return checked;
}

for (const path of routes) {
  const { body, age } = await getJson(path);
  if (path === '/api/market') {
    assert.equal(body.unit, 'toman', 'market unit must be toman');
    assert.ok(body.data && typeof body.data === 'object', 'market data object missing');
    assert.ok(Number(body.data.gold18?.price) > 0, 'gold18 reference price missing');
    report.push({ route: path, ageSeconds: Math.round(age), gold18Toman: body.data.gold18.price, unit: body.unit });
  } else if (path === '/api/funds') {
    assert.ok(Array.isArray(body.funds), 'funds array missing');
    assert.ok(Number.isFinite(Number(body.universeSize)), 'universeSize missing');
    const priced = body.funds.filter(x => Number(x.lastPrice) > 0 || Number(x.closePrice) > 0).length;
    const books = checkBook(body.funds, path);
    if (!body.funds.length) warnings.push(path + ': no matching symbols returned; verify during market hours');
    if (priced < body.funds.length) warnings.push(path + ': ' + (body.funds.length - priced) + ' rows have no positive last/close price');
    report.push({ route: path, ageSeconds: Math.round(age), count: body.funds.length, priced, booksChecked: books, universeSize: body.universeSize });
  } else if (path === '/api/watch') {
    assert.ok(Array.isArray(body.funds), 'watch funds array missing');
    assert.equal(Number(body.intervalSeconds), 10, 'watch intervalSeconds should be 10');
    const priced = body.funds.filter(x => Number(x.priceToman) > 0).length;
    const books = checkBook(body.funds, path);
    if (!body.funds.length) warnings.push(path + ': no matching symbols returned; verify during market hours');
    if (priced < body.funds.length) warnings.push(path + ': ' + (body.funds.length - priced) + ' rows have no positive last price');
    report.push({ route: path, ageSeconds: Math.round(age), count: body.funds.length, priced, booksChecked: books, universeSize: body.universeSize });
  } else if (path === '/api/rank') {
    assert.ok(Array.isArray(body.ranking), 'ranking array missing');
    assert.ok(Number.isFinite(Number(body.analysed)), 'analysed count missing');
    if (body.analysed === 0) warnings.push(path + ': no symbols analysed; inspect errors and verify during market hours');
    report.push({ route: path, ageSeconds: Math.round(age), requested: body.requested, analysed: body.analysed, failed: body.failed, top: body.ranking[0]?.symbol || null });
  }
}

console.log(JSON.stringify({ ok: true, base, checkedAt: new Date().toISOString(), report, warnings }, null, 2));
if (warnings.length) process.exitCode = 2;
