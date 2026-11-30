// Сквозной тест: сервер в тестовом режиме, база в памяти, вход, сбор, сводка, планы.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.mjs';
import { createServer } from '../src/server.mjs';
import { runSync } from '../src/sync.mjs';
import { createMockClient, createMockCostsSource } from '../src/wb/mock.mjs';

const NM = [1293796729, 1293819178, 1293550875];
const cfg = { mock: true, wbToken: '', sessionSecret: 'x'.repeat(40), trackedNmIds: NM, basePath: '/management/wb-funnel', cookieSecure: false };
const quiet = { warn() {}, error() {}, log() {} };

test('API: вход, сбор, сводка, симулятор, планы, журнал', async () => {
  const db = openDb('', { memory: true });
  const run = await runSync(db, { kind: 'full', client: createMockClient({ nmIds: NM }), costsSource: createMockCostsSource(), nmIds: NM, log: quiet });
  assert.equal(run.status, 'ok', JSON.stringify(run.details.filter((d) => !d.ok)));
  const TOKEN = 'T'.repeat(43);
  const server = createServer({ db, cfg, log: quiet, verifyToken: async (t) => (t === TOKEN ? Date.now() + 3600_000 : null) });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, path, body, { csrf = true } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(cookie ? { Cookie: cookie } : {}), ...(csrf ? { 'X-Requested-With': 'wb-funnel' } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* не JSON */
    }
    return { status: res.status, json, text };
  };
  try {
    assert.equal((await call('GET', '/api/overview')).status, 401);
    assert.equal((await call('POST', '/api/login', { token: 'неверно' })).status, 401);
    assert.equal((await call('POST', '/api/login', { token: TOKEN })).status, 200);
    assert.match(cookie, /^wb_funnel_session=/);

    const ov = await call('GET', '/api/overview');
    assert.equal(ov.status, 200);
    assert.equal(ov.json.products.length, 3);
    assert.ok(ov.json.products[0].week.open > 0);
    assert.equal(ov.json.period.key, '7');
    const ov30 = await call('GET', '/api/overview?period=30');
    assert.equal(ov30.json.period.key, '30');
    assert.ok(ov30.json.products[0].week.open >= ov.json.products[0].week.open);
    const ovc = await call('GET', `/api/overview?period=custom&from=${ov.json.period.from}&to=${ov.json.period.to}`);
    assert.equal(ovc.json.period.key, 'custom');
    assert.equal(ovc.json.products[0].week.open, ov.json.products[0].week.open);
    assert.equal((await call('GET', '/api/overview?period=custom&from=2026-11-20&to=2026-11-10')).status, 400);

    // без заголовка защиты изменяющий запрос отклоняется
    assert.equal((await call('PUT', '/api/products/1293819178', { cost_per_unit: 250 }, { csrf: false })).status, 403);
    // себестоимость из таблицы «Финансы V3» вручную не меняется
    assert.equal((await call('PUT', '/api/products/1293819178', { cost_per_unit: 250 })).status, 409);
    let prod = await call('GET', '/api/products/1293819178');
    assert.equal(prod.json.summary.unit.cost, 202.5);
    assert.equal(prod.json.summary.costSource, 'sheet');
    // товар, которого нет в таблице, — можно вручную
    db.prepare('UPDATE products SET cost_source = NULL, cost_per_unit = NULL WHERE nm_id = 1293550875').run();
    assert.equal((await call('PUT', '/api/products/1293550875', { cost_per_unit: -5 })).status, 400);
    assert.equal((await call('PUT', '/api/products/1293550875', { cost_per_unit: 140 })).status, 200);
    prod = await call('GET', '/api/products/1293550875');
    assert.equal(prod.json.summary.costSource, 'manual');
    assert.equal((await call('GET', '/api/products/123')).status, 404);
    // страница товара — за тот же период, что и «Сводка»: по умолчанию 7 дней; короткий период — график за 14 дней
    assert.equal(prod.json.series.length, 7);
    assert.equal((await call('GET', '/api/products/1293550875?period=30')).json.series.length, 30);
    const prodToday = await call('GET', '/api/products/1293550875?period=today');
    assert.equal(prodToday.json.period.key, 'today');
    assert.equal(prodToday.json.series.length, 14);
    assert.equal((await call('GET', '/api/products/1293550875?period=custom&from=2026-12-01&to=2026-11-01')).status, 400);
    // общий график магазина на «Сводке»
    const ovDaily = await call('GET', '/api/overview?period=30');
    assert.equal(ovDaily.json.daily.length, 30);
    // «Что делать с товаром»
    const advice = await call('GET', '/api/advice');
    assert.equal(advice.status, 200);
    assert.ok(advice.json.products.length > 0);
    assert.ok(advice.json.products.every((p) => Array.isArray(p.problems)));

    const sim = await call('POST', '/api/simulate', { nmId: 1293819178, strategyKey: 'reviews', params: { reviews: 20 } });
    assert.equal(sim.status, 200);
    assert.ok(sim.json.scenario.totals.orders >= sim.json.base.totals.orders);

    const created = await call('POST', '/api/plans', { nmId: 1293819178, strategyKey: 'reviews', params: { reviews: 20 }, note: 'тест' });
    const id = created.json.id;
    assert.equal((await call('POST', `/api/plans/${id}/activate`, { startDate: '2026-11-20' })).status, 200);
    assert.equal((await call('DELETE', `/api/plans/${id}`)).status, 409, 'активный план не удаляется');
    const plans = await call('GET', '/api/plans');
    assert.equal(plans.json.plans[0].status, 'active');
    assert.ok(plans.json.plans[0].progress.days.length > 0);
    // «до и после» — только факт; шаги плана отмечаются галочками
    assert.equal(plans.json.plans[0].beforeAfter.rows.length, 5);
    assert.ok(plans.json.plans[0].steps.length > 0);
    const checks = await call('PUT', `/api/plans/${id}/checks`, { checks: [0, 2, 2, 99, 'x'] });
    assert.deepEqual(checks.json.checks, [0, 2]);
    assert.deepEqual((await call('GET', '/api/plans')).json.plans[0].checks, [0, 2]);

    const j = await call('GET', '/api/journal');
    assert.ok(j.json.entries.some((e) => e.text.includes('Запущена стратегия')));
    assert.equal((await call('POST', '/api/journal', { text: '' })).status, 400);

    const md = await call('GET', '/api/export/claude');
    assert.match(md.text, /# Воронка WB/);
    assert.match(md.text, /Отзывы за баллы/);

    assert.equal((await call('PUT', '/api/settings', { targetDrrPct: 'abc' })).status, 400);
    assert.equal((await call('PUT', '/api/settings', { targetDrrPct: 25 })).json.settings.targetDrrPct, 25);

    // статические файлы и защита от выхода за пределы папки
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.ok(page.headers.get('content-security-policy'));
    const outside = await fetch(base + '/..%2F.env');
    assert.equal(outside.status, 404);
    // Реклама: кампания из тестового WB, прогноз, факт, советы и калькулятор
    const ads = await call('GET', '/api/ads');
    assert.equal(ads.status, 200);
    const item = ads.json.items[0];
    assert.ok(['plus', 'minus', 'likely_plus', 'likely_minus', 'nodata', 'idle'].includes(item.verdict.key));
    assert.equal(typeof item.week.spend, 'number');
    assert.equal(item.campaign.paymentType, 'cpc');
    assert.equal(item.inputs.bid, 9);
    assert.ok(item.forecast && item.comparison && item.recommendations.length > 0);
    assert.match(item.unit.commissionSource, /^финотчёт WB по товару за 90 дней/);
    const calc = await call('POST', '/api/ads/calc', { advertId: item.campaign.advertId, nmId: item.nmId, bid: 12 });
    assert.equal(calc.status, 200);
    assert.ok(calc.json.economics.drrPct > item.economics.drrPct);
    assert.equal((await call('POST', '/api/ads/calc', { advertId: 1, nmId: item.nmId })).status, 404);
    const ovAds = await call('GET', '/api/overview');
    assert.ok(ovAds.json.products.some((p) => p.campaigns.length === 1));
  } finally {
    server.close();
    db.close();
  }
});
