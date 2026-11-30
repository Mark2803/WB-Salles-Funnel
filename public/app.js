// Интерфейс инструмента «WB Воронка». Одна страница, переключение вкладок по адресу (#/...).
(function () {
  'use strict';
  const $app = document.getElementById('app');
  const C = window.Charts;


  // Юнит-экономика: каждая строка — с источником; чего нет — так и написано (никаких придуманных цифр)
  function unitTable(u) {
    const price = u.price;
    const part = (pctV) => (price != null && pctV != null ? (price * pctV) / 100 : null);
    const src = (t) => (t ? `<span class="small muted">(${esc(t)})</span>` : '');
    const none = (why) => `<span class="down small">нет данных${why ? ` — ${esc(why)}` : ''}</span>`;
    const row = (label, value, source, tip) => `<tr><td>${tip ? `<span class="term" tabindex="0" data-tip="${esc(tip)}">${esc(label)}</span>` : esc(label)} ${source}</td><td class="num">${value}</td></tr>`;
    return `
      <table class="data compact"><tbody>
        ${row('Цена продажи', rub(price), src('ваша цена после вашей скидки, из WB'), 'Цена, по которой продаёте после вашей скидки. От неё WB считает комиссию.')}
        ${row(`Комиссия WB${u.commissionPct != null ? ` ${pct(u.commissionPct)}` : ''}`, u.commissionPct != null ? `−${rub(part(u.commissionPct))}` : none(), src(u.commissionSource), 'Процент, который WB забирает с продажи. Тариф WB по предмету товара, после первых продаж — факт из финотчёта.')}
        ${row(`Эквайринг${u.acquiringPct != null ? ` ${pct(u.acquiringPct, 2)}` : ''}`, u.acquiringPct != null ? `−${rub(part(u.acquiringPct))}` : none('появится из финотчёта WB'), src(u.acquiringSource), 'Плата за приём оплаты картой. WB удерживает её в финотчёте; отдельного тарифа в API нет.')}
        ${row(`Налог${u.taxPct != null ? ` ${pct(u.taxPct)}` : ''}`, u.taxPct != null ? `−${rub(part(u.taxPct))}` : none('укажите ставку в «Настройках»'), src(u.taxPct != null ? 'ваша ставка из «Настроек»' : ''), 'Зависит от вашей системы налогообложения. Считается от цены продажи.')}
        ${row('Логистика на проданную штуку', u.logisticsPerSold != null ? `−${rub(u.logisticsPerSold)}` : none(), src([u.logisticsSource, u.logisticsDetail].filter(Boolean).join('; ')), 'Доставка до покупателя по тарифу WB для склада, где лежит товар: первый литр + доп. литры. На проданную штуку — с учётом невыкупов (÷ доля выкупа).')}
        ${row('Хранение на проданную штуку', u.storagePerSold != null ? `−${rub(u.storagePerSold)}` : none(), src([u.storageSource, u.storageDetail].filter(Boolean).join('; ')), 'Хранение начисляется за каждый день по тарифу склада за литраж. На штуку = тариф в день × сколько дней товар пролежит до продажи.')}
        ${row('Себестоимость', u.cost != null ? `−${rub(u.cost)}` : none('лист «Себестоимость»'), src(u.cost != null ? '«Финансы V3»' : ''))}
        <tr class="total"><td><b>Прибыль с продажи до рекламы</b></td><td class="num"><b>${rub(u.profitPerUnit)}</b></td></tr>
        ${row(`× выкуп ${u.buyoutPct != null ? pct(u.buyoutPct, 0) : '—'} = прибыль с заказа`, u.profitPerUnit != null ? rub(u.buyoutPct != null ? (u.profitPerUnit * u.buyoutPct) / 100 : u.profitPerUnit) : '—', src(u.buyoutSource || 'выкуп неизвестен — без учёта невыкупов'), 'Из 100 заказов покупатели забирают столько. Реклама платится за каждый заказ, а деньги приходят только за выкупленные.')}
      </tbody></table>
      ${u.missing?.length ? `<div class="warn small"><b>Расчёт неполный</b>, не учтено: ${u.missing.map(esc).join('; ')}.</div>` : '<p class="small good">Все строки — по данным WB и вашим.</p>'}`;
  }

  // Шпаргалка: что значит каждый показатель. Наведите мышку (или нажмите) на подчёркнутое слово.
  const TERMS = {
    'Показы': { text: 'Сколько раз карточку показали покупателям в рекламе (поиск или рекомендации).', act: 'Мало показов — ставка ниже конкурентов или узкие запросы.' },
    'Клики': { text: 'Сколько раз покупатели нажали на рекламную карточку.', act: '' },
    CTR: { text: 'Кликабельность: из 100 увидевших карточку сколько кликнули. CTR = клики ÷ показы × 100%. В поиске WB обычно 3–8%.', act: 'Низкий CTR — меняйте главное фото, название, цену. Ставка тут не поможет.' },
    CPC: { text: 'Цена клика: сколько вы реально заплатили за один клик. CPC = затраты ÷ клики. На WB это обычно меньше ставки (аукцион второй цены).', act: 'Сравнивайте с безубыточной ставкой на этой же странице.' },
    CPM: { text: 'Цена 1000 показов. CPM = затраты ÷ показы × 1000. Главное для кампаний с оплатой за показы; при оплате за клики — справочно.', act: '' },
    'Корзины': { text: 'Сколько раз после клика по рекламе товар положили в корзину (включая другие ваши товары).', act: 'Кладут, но не заказывают — цена, срок доставки или отзывы.' },
    'Заказы': { text: 'Заказы после клика по рекламе — как в отчёте WB, вместе с заказами других ваших товаров.', act: '' },
    CR: { text: 'Конверсия: из 100 кликнувших сколько заказали. CR = заказы ÷ клики × 100%. Надёжна примерно после 100 кликов.', act: 'Низкий CR — дело в карточке: отзывы, рейтинг, описание, цена против конкурентов.' },
    'Затраты': { text: 'Сколько списано за рекламу за период.', act: '' },
    CPO: { text: 'Цена заказа: сколько рекламы ушло на один заказ. CPO = затраты ÷ заказы. Главный показатель.', act: 'CPO меньше прибыли с заказа — реклама в плюс; больше — в минус.' },
    CPS: { text: 'Цена продажи (выкупа): затраты ÷ выкупы. Как CPO, но с учётом невыкупов. У чая выкуп ~95%, поэтому CPS ≈ CPO ÷ 0,95.', act: '' },
    'Сумма заказов': { text: 'На сколько рублей заказали после клика по рекламе (в ценах покупателя).', act: '' },
    'Маржа': { text: 'Сколько остаётся с одной проданной штуки до рекламы: цена − комиссия WB − логистика − хранение − налог − себестоимость. Все цифры — из финотчёта и тарифов WB; чего нет — пишется «расчёт неполный».', act: 'Это потолок: больше, чем маржа, на рекламу одного заказа тратить нельзя.' },
    'Доля маржи на рекламу': { text: 'Какую часть маржи забрала реклама: затраты на рекламу ÷ (заказы × выкуп × маржа с продажи). 30% — из каждых 100 ₽ маржи 30 ₽ ушло на рекламу. В отличие от ДРР (от цены), сразу видно, сколько осталось вам.', act: 'До 50% — спокойно, 50–100% — реклама почти всё съедает, 100% и больше — работаете в минус.' },
    'ДРР': { text: 'Доля рекламных расходов: реклама в процентах от суммы заказов. ДРР = затраты ÷ сумма заказов × 100%. В отчёте WB — «Доля затрат».', act: 'ДРР выше потолка (прибыль с заказа в % от цены) — реклама в минус.' },
    ROAS: { text: 'Окупаемость рекламы: сколько рублей заказов на 1 рубль рекламы. ROAS = сумма заказов ÷ затраты = 100 ÷ ДРР.', act: 'То же, что ДРР, только наоборот: больше — лучше.' },
    'Позиция': { text: 'Место карточки в выдаче по рекламным запросам. API WB для рекламы его не отдаёт — смотрите в кабинете.', act: '' },
    'Ставка': { text: 'Сколько вы готовы платить за клик (или за 1000 показов). Списывается обычно меньше — по второй цене.', act: '' },
    'Безубыточная ставка': { text: 'Ставка, при которой реклама работает в ноль: маржа с заказа (после всех расходов WB и себестоимости, с учётом выкупа) × конверсия клика в заказ, пересчитанная на долю списания WB (аукцион второй цены). Считается от маржи, не от цены.', act: 'Ставьте ниже: чем дальше от неё, тем больше прибыли с каждого рекламного заказа.' },
    'Переходы': { text: 'Сколько раз открыли карточку товара (из поиска, каталога, рекламы).', act: '' },
    '→ корзина': { text: 'Из открывших карточку — сколько положили в корзину, %.', act: '' },
    '→ заказ': { text: 'Из положивших в корзину — сколько заказали, %.', act: '' },
    'Выкуп': { text: 'Доля заказов, которые покупатели забрали и оплатили.', act: '' },
  };
  const term = (key, label = key) => {
    const t = TERMS[key];
    if (!t) return esc(label);
    return `<span class="term" tabindex="0" data-tip="${esc(t.text + (t.act ? ` Что делать: ${t.act}` : ''))}">${esc(label)}</span>`;
  };

  const COLORS = { open: '#2f6fd6', cart: '#d69a00', orders: '#7b2cbf', buyouts: '#2e9e5b', spend: '#d64545', grey: '#a8a4b0', plan: '#a8a4b0' };
  const state = { strategies: null, overview: null };

  // ---------- Утилиты ----------
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const n = (v, d = 0) => (v == null || Number.isNaN(v) ? '—' : Number(v).toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
  const rub = (v) => (v == null ? '—' : `${n(v)} ₽`);
  const pct = (v, d = 1) => (v == null ? '—' : `${n(v, d)}%`);
  const shortTitle = (t, vc) => {
    if (!t) return vc || '';
    return t.replace('Чайная паста', '').replace(/\s+/g, ' ').trim();
  };
  const delta = (v) => (v == null ? '' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '▲' : '▼'} ${Math.abs(v)}%</span>`);

  async function api(path, opts = {}) {
    const res = await fetch(`api/${path}`, {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'wb-funnel', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (res.status === 401 && path !== 'login') {
      showLogin('Время доступа закончилось. Откройте инструмент заново через админку → «Менеджмент».');
      throw new Error('Нужно войти');
    }
    if (opts.raw) return res;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Ошибка ${res.status}`);
    return data;
  }

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 4000);
  }

  function setActiveTab(name) {
    document.querySelectorAll('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
  }

  function applyWidths(root) {
    root.querySelectorAll('[data-w]').forEach((e) => (e.style.width = `${Math.max(0, Math.min(100, Number(e.dataset.w)))}%`));
  }

  // ---------- Вход (через «Менеджмент» админки) ----------
  // Админка после ввода PIN открывает инструмент по адресу …/#t=ТОКЕН.
  // Токен сразу обмениваем на сессию инструмента и убираем из адресной строки.
  function takeTokenFromUrl() {
    const m = location.hash.match(/(?:^#|&)t=([^&]+)/);
    if (!m) return null;
    history.replaceState(null, '', `${location.pathname}${location.search}#/`);
    return decodeURIComponent(m[1]);
  }

  function showLogin(message) {
    document.getElementById('topbar').classList.add('hidden');
    $app.innerHTML = `
      <div class="login">
        <h2>WB Воронка</h2>
        <p>${esc(message || 'Доступ закрыт. Откройте инструмент через админку → «Менеджмент» (ввод PIN) → карточка «Воронка продаж WB».')}</p>
        <p><a class="btn" href="/admin/management">Открыть «Менеджмент»</a></p>
        <p class="small muted">Доступ действует 60 минут после ввода PIN, как у остальных инструментов «Менеджмента».</p>
      </div>`;
  }

  // ---------- Верхняя панель ----------
  // Данные собираются сами по расписанию. Открытая страница раз в 2 минуты проверяет, не закончился ли новый сбор,
  // и сама перерисовывается (если вы ничего не вводите).
  let seenRunId = null;
  async function refreshSyncStatus() {
    try {
      const s = await api('sync');
      const last = s.runs[0];
      const finished = s.runs.find((r) => r.finished_at);
      if (finished && seenRunId !== null && finished.id !== seenRunId && !s.running) {
        const typing = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
        if (!typing) route();
      }
      if (finished) seenRunId = finished.id;
      const el = document.getElementById('syncStatus');
      if (s.running) el.textContent = 'Идёт сбор данных…';
      else if (last) {
        const when = new Date(last.finished_at || last.started_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        const bad = last.details.filter((d) => !d.ok).length;
        el.textContent = `Обновлено ${when}${bad ? ` · ошибок: ${bad}` : ''}`;
      } else el.textContent = 'Данных ещё нет';
      document.getElementById('btnSync').disabled = s.running;
      if (s.running) setTimeout(refreshSyncStatus, 8000);
      document.getElementById('btnSync').title = `Данные обновляются сами: каждые ${s.everyHours ?? 1} ч и полный сбор раз в сутки. Кнопка — если нужно прямо сейчас (например, только что поменяли ставку в кабинете WB).`;
    } catch {
      /* нет доступа — покажется вход */
    }
  }

  setInterval(() => {
    if (document.visibilityState === 'visible') refreshSyncStatus();
  }, 120_000);

  document.getElementById('btnSync').addEventListener('click', async () => {
    try {
      await api('sync', { method: 'POST', body: { kind: 'quick' } });
      toast('Сбор данных запущен. Из-за лимитов WB это займёт 2–5 минут.');
      refreshSyncStatus();
    } catch (err) {
      toast(err.message);
    }
  });
  document.getElementById('btnClaude').addEventListener('click', async () => {
    try {
      const res = await api('export/claude', { raw: true });
      showTextModal(await res.text());
    } catch (err) {
      toast(err.message);
    }
  });
  document.getElementById('btnLogout').addEventListener('click', async () => {
    await api('logout', { method: 'POST' }).catch(() => {});
    showLogin('Вы вышли. Чтобы вернуться, откройте инструмент через админку → «Менеджмент».');
  });

  function showTextModal(text) {
    document.getElementById('exportBox')?.remove();
    $app.insertAdjacentHTML('afterbegin', `<div class="panel" id="exportBox"><h3>Сводка по всей «Воронке» для ИИ</h3>
      <p class="muted">Товары, юнит-экономика, реклама, стратегии, журнал, отзывы, тарифы и настройки — одним текстом. Нажмите «Скопировать» и вставьте в чат с ИИ (Ctrl+V). Сама сводка никуда не отправляется.</p>
      <p><button class="btn" id="exportCopy" type="button">Скопировать</button> <button class="btn ghost" id="exportClose" type="button">Закрыть</button> <span class="small muted" id="exportDone"></span></p>
      <textarea id="exportText" rows="14" readonly></textarea></div>`);
    const ta = document.getElementById('exportText');
    ta.value = text;
    document.getElementById('exportClose').onclick = () => document.getElementById('exportBox')?.remove();
    document.getElementById('exportCopy').onclick = async () => {
      const done = document.getElementById('exportDone');
      try {
        await navigator.clipboard.writeText(text);
        done.textContent = 'Скопировано — вставьте в чат.';
      } catch {
        ta.focus();
        ta.select();
        done.textContent = 'Не удалось скопировать автоматически: текст выделен, нажмите Ctrl+C.';
      }
    };
    window.scrollTo(0, 0);
  }

  // ---------- Маршрутизация ----------
  async function route() {
    const hash = location.hash || '#/';
    const [path, query] = hash.slice(1).split('?');
    const params = new URLSearchParams(query || '');
    const parts = path.split('/').filter(Boolean);
    try {
      if (parts[0] === 'product' && parts[1]) return await viewProduct(Number(parts[1]));
      if (parts[0] === 'strategies') return await viewStrategies(params);
      if (parts[0] === 'ads') return await viewAds(params);
      if (parts[0] === 'journal') return await viewJournal();
      if (parts[0] === 'settings') return await viewSettings();
      return await viewSummary();
    } catch (err) {
      if (err.message !== 'Нужно войти') $app.innerHTML = `<div class="panel"><b>Ошибка:</b> ${esc(err.message)}</div>`;
    }
  }
  window.addEventListener('hashchange', () => (/(?:^#|&)t=/.test(location.hash) ? boot() : route()));

  // ---------- Сводка ----------
  async function viewSummary() {
    setActiveTab('summary');
    $app.innerHTML = '<p class="muted">Загрузка…</p>';
    // Период запоминается в браузере; по умолчанию — 7 дней
    const PERIODS = [['today', 'Сегодня'], ['yesterday', 'Вчера'], ['7', '7 дней'], ['14', '14 дней'], ['30', '30 дней'], ['all', 'Весь период'], ['custom', 'Свои даты']];
    let periodKey = '7';
    let custom = null; // свои даты из календаря: { from, to }
    try {
      periodKey = localStorage.getItem('wbSummaryPeriod') || '7';
      custom = JSON.parse(localStorage.getItem('wbSummaryCustom') || 'null');
    } catch { /* браузер без localStorage */ }
    if (!PERIODS.some(([k]) => k === periodKey) || (periodKey === 'custom' && !(custom?.from && custom?.to))) periodKey = '7';
    const query = periodKey === 'custom' ? `custom&from=${encodeURIComponent(custom.from)}&to=${encodeURIComponent(custom.to)}` : encodeURIComponent(periodKey);
    let data;
    try {
      data = await api(`overview?period=${query}`);
    } catch (err) {
      if (periodKey !== 'custom') throw err;
      // Сохранённые даты не подошли (например, сменился год) — показываем 7 дней
      try { localStorage.setItem('wbSummaryPeriod', '7'); } catch { /* браузер без localStorage */ }
      data = await api('overview?period=7');
    }
    state.overview = data;
    const per = data.period;
    const fmtDate = (d) => (d ? d.split('-').reverse().join('.') : '—');
    const perTitle = per.key === 'custom' ? `Сводка за ${per.from === per.to ? fmtDate(per.from) : `${fmtDate(per.from)} — ${fmtDate(per.to)}`}` : per.key === 'today' ? 'Сводка за сегодня' : per.key === 'yesterday' ? 'Сводка за вчера' : per.key === 'all' ? 'Сводка за весь период' : `Сводка за ${per.label}`;
    const perShort = per.key === 'all' ? 'за весь период' : per.key === 'today' || per.key === 'yesterday' ? per.label : per.short;
    const perRange = per.from === per.to ? fmtDate(per.from) : `${fmtDate(per.from)} — ${fmtDate(per.to)}`;
    const perNote = per.key === 'all' ? 'без сравнения' : `сравнение с ${per.prevFrom === per.prevTo ? fmtDate(per.prevFrom) : `${fmtDate(per.prevFrom)} — ${fmtDate(per.prevTo)}`}`;
    const shortData = per.dataFrom && per.from < per.dataFrom;
    document.getElementById('mockBanner').classList.toggle('hidden', !data.mock);
    const ps = data.products;
    const sum = (f) => ps.reduce((s, p) => s + (f(p) || 0), 0);
    const cur = { open: sum((p) => p.week.open), orders: sum((p) => p.week.orders), orderSum: sum((p) => p.week.orderSum), spend: sum((p) => p.week.ads.spend), buyouts: sum((p) => p.week.buyouts) };
    const prev = { open: sum((p) => p.prevWeek.open), orders: sum((p) => p.prevWeek.orders), orderSum: sum((p) => p.prevWeek.orderSum) };
    const allPrevFull = per.key !== 'all' && ps.every((p) => p.prevFull);
    const ch = (a, b) => (allPrevFull && b ? Math.round(((a - b) / b) * 100) : null);
    // Изменение к прошлому периоду: если за прошлый период в базе не все дни — «мало данных» вместо «▲ 5000%»
    const deltaP = (v, full) => (per.key === 'all' ? '' : !full ? '<span class="muted">мало данных</span>' : delta(v));
    const profitKnown = ps.filter((p) => p.weekProfit != null);
    const profit = profitKnown.length ? sum((p) => p.weekProfit) : null;
    const drr = cur.spend > 0 && cur.orderSum ? (cur.spend / cur.orderSum) * 100 : null;
    const marginKnown = ps.filter((p) => p.weekMargin != null);
    const margin = marginKnown.length ? marginKnown.reduce((a, p) => a + p.weekMargin, 0) : null;
    const spendKnown = marginKnown.reduce((a, p) => a + (p.week.ads.spend || 0), 0);
    const adShare = margin > 0 && spendKnown > 0 ? (spendKnown / margin) * 100 : null;
    const alerts = ps.flatMap((p) => p.alerts.filter((a) => a.level !== 'info').map((a) => ({ ...a, p })));
    alerts.sort((a, b) => (a.level === 'critical' ? -1 : 1) - (b.level === 'critical' ? -1 : 1));
    const noCost = ps.filter((p) => p.unit.cost == null).length;
    const hasData = ps.some((p) => p.week.days > 0);

    $app.innerHTML = `
      <div class="period-head">
        <h1>${esc(perTitle)}</h1>
        <div class="period-switch" role="group" aria-label="Период">${PERIODS.map(([k, l]) => `<button type="button" class="${k === per.key ? 'active' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
      </div>
      <form class="custom-range ${per.key === 'custom' ? '' : 'hidden'}" id="customRange">
        <label>с <input type="date" name="from" required min="${esc(per.dataFrom || '')}" max="${esc(data.today)}" value="${esc(custom?.from || per.from)}"></label>
        <label>по <input type="date" name="to" required min="${esc(per.dataFrom || '')}" max="${esc(data.today)}" value="${esc(custom?.to || per.to)}"></label>
        <button class="btn small" type="submit">Показать</button>
        <span class="small down" id="customRangeErr"></span>
      </form>
      <p class="muted">По ${ps.length} артикулам · ${esc(perRange)} · ${esc(perNote)} · данные по дням есть с ${esc(fmtDate(per.dataFrom))}</p>
      ${shortData ? `<div class="warn">Данные в базе есть только с ${esc(fmtDate(per.dataFrom))}, поэтому цифры не за полный период. Воронка копит историю сама — каждый день добавляется новый.</div>` : ''}
      ${hasData ? '' : '<div class="warn">Данных пока нет. Первый сбор начнётся сам в течение 10 минут после запуска (или нажмите «Обновить сейчас» вверху) и займёт несколько минут.</div>'}
      <div class="kpis">
        <div class="kpi"><div class="label">Переходы в карточки</div><div class="value">${n(cur.open)}</div><div class="delta">${deltaP(ch(cur.open, prev.open), allPrevFull)}</div></div>
        <div class="kpi"><div class="label">Заказы, шт.</div><div class="value">${n(cur.orders)}</div><div class="delta">${deltaP(ch(cur.orders, prev.orders), allPrevFull)}</div></div>
        <div class="kpi"><div class="label">Заказы, ₽</div><div class="value">${rub(cur.orderSum)}</div><div class="delta">${deltaP(ch(cur.orderSum, prev.orderSum), allPrevFull)}</div></div>
        <div class="kpi"><div class="label">Реклама, ₽</div><div class="value">${rub(cur.spend)}</div><div class="delta muted">${term('ДРР')} ${pct(drr)}</div></div>
        <div class="kpi"><div class="label">${term('Маржа', 'Маржа до рекламы')}</div><div class="value">${margin == null ? '—' : rub(margin)}</div><div class="delta muted">${term('Доля маржи на рекламу', 'реклама съела')} ${adShare == null ? '—' : `<b class="${adShare >= 100 ? 'down' : adShare >= 50 ? '' : 'up'}">${pct(adShare, 0)}</b>`}</div></div>
        <div class="kpi"><div class="label">Ожидаемая прибыль после рекламы</div><div class="value">${profit == null ? '—' : rub(profit)}</div><div class="delta muted">${noCost ? `нет себестоимости у ${noCost} арт.` : 'по всем артикулам'}</div></div>
      </div>
      <div class="panel">
        <h2>Что требует внимания</h2>
        ${alerts.length ? `<ul class="alerts">${alerts.slice(0, 12).map((a) => `<li class="${a.level}"><b>${esc(shortTitle(a.p.title, a.p.vendorCode))}</b> — ${esc(a.text)}</li>`).join('')}</ul>` : '<p class="muted">Всё спокойно.</p>'}
      </div>
      <div class="panel">
        <h2>Артикулы</h2>
        <div class="table-wrap"><table class="data">
          <thead><tr>
            <th></th><th>Товар</th><th class="num">Цена</th><th class="num">Остаток</th><th class="num">${term('Переходы')}</th><th class="num">${term('→ корзина')}</th><th class="num">${term('→ заказ')}</th>
            <th class="num">Заказы</th><th>${ps[0]?.sparkOrders?.length || 14} дн.</th><th class="num">${term('ДРР')}</th><th class="num">${term('Доля маржи на рекламу', 'Реклама / маржа')}</th><th class="num" title="Ожидаемая: заказы × доля выкупа × прибыль с продажи − реклама">Прибыль ${esc(perShort)} (ожид.)</th><th class="num">Рейтинг</th><th>Стратегия</th>
          </tr></thead>
          <tbody>${ps
            .map(
              (p) => `<tr class="clickable" data-nm="${p.nmId}">
              <td><span class="dot ${p.status}"></span></td>
              <td><div class="trunc">${esc(shortTitle(p.title, p.vendorCode))}</div><div class="small muted">${p.nmId}</div></td>
              <td class="num">${rub(p.snapshot.seller_price)}</td>
              <td class="num">${n(p.snapshot.stocks_wb)}<div class="small muted">${p.stockDays != null ? `~${p.stockDays} дн.` : ''}</div></td>
              <td class="num">${n(p.week.open)}<div class="small">${deltaP(p.changes.open, p.prevFull)}</div></td>
              <td class="num">${pct(p.week.cartConv)}</td>
              <td class="num">${pct(p.week.orderConv)}</td>
              <td class="num">${n(p.week.orders)}<div class="small">${deltaP(p.changes.orders, p.prevFull)}</div></td>
              <td>${C.spark(p.sparkOrders)}</td>
              <td class="num">${pct(p.week.ads.drr)}</td>
              <td class="num">${p.adShareOfMarginPct == null ? '—' : `<span class="${p.adShareOfMarginPct >= 100 ? 'down' : ''}">${pct(p.adShareOfMarginPct, 0)}</span>`}</td>
              <td class="num">${p.weekProfit == null ? '<span class="muted small">нет себест.</span>' : rub(p.weekProfit)}</td>
              <td class="num">${p.snapshot.feedback_rating ? n(p.snapshot.feedback_rating, 1) : '—'}</td>
              <td>${p.activePlan ? `<span class="tag">${esc(p.activePlan.title)}</span>` : ''}${(p.campaigns || []).map((c) => `<a class="tag ${c.status === 9 ? 'green' : 'grey'}" href="#/ads?c=${c.advertId}" title="${esc(c.name)}">Реклама: ${c.paymentType === 'cpm' ? 'показы' : 'клики'}${c.bid != null ? `, ${n(c.bid, 1)} ₽` : ''}${c.status === 11 ? ' (пауза)' : c.status === 4 ? ' (не запущена)' : ''}</a>`).join(' ')}${!p.activePlan && !(p.campaigns || []).length ? '<span class="tag grey">нет</span>' : ''}</td>
            </tr>`,
            )
            .join('')}</tbody>
        </table></div>
        <p class="small muted">Органических показов и общего CTR в API WB нет — воронка начинается с переходов в карточку. Показы и CTR есть по рекламе на странице товара.</p>
      </div>`;
    $app.querySelectorAll('tr[data-nm]').forEach((tr) => tr.addEventListener('click', () => (location.hash = `#/product/${tr.dataset.nm}`)));
    $app.querySelectorAll('[data-period]').forEach((b) =>
      b.addEventListener('click', () => {
        // «Свои даты» сначала только открывает календарь; период меняется по кнопке «Показать»
        if (b.dataset.period === 'custom') {
          document.getElementById('customRange').classList.remove('hidden');
          document.querySelector('#customRange input[name=from]').focus();
          return;
        }
        try { localStorage.setItem('wbSummaryPeriod', b.dataset.period); } catch { /* браузер без localStorage */ }
        viewSummary();
      }),
    );
    document.getElementById('customRange').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target;
      const from = f.from.value;
      const to = f.to.value;
      const errEl = document.getElementById('customRangeErr');
      const days = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1 : 0;
      const err = !from || !to ? 'Укажите обе даты.' : from > to ? 'Дата «с» позже даты «по».' : to > data.today ? 'Дата «по» не может быть позже сегодняшней.' : days > 366 ? 'Промежуток не может быть длиннее года.' : '';
      if (err) { errEl.textContent = err; return; }
      try {
        localStorage.setItem('wbSummaryPeriod', 'custom');
        localStorage.setItem('wbSummaryCustom', JSON.stringify({ from, to }));
      } catch { /* браузер без localStorage */ }
      viewSummary();
    });
  }

  // ---------- Товар ----------
  async function viewProduct(nmId) {
    setActiveTab('summary');
    $app.innerHTML = '<p class="muted">Загрузка…</p>';
    const d = await api(`products/${nmId}?days=30`);
    const s = d.summary;
    const w = s.week;
    const labels = d.series.map((x) => x.date);
    const markers = d.journal
      .map((j) => ({ index: labels.indexOf(j.date), text: `${j.date}: ${j.text}` }))
      .filter((m) => m.index >= 0);
    const u = s.unit;
    const funnelSteps = [
      ['Переходы в карточку', w.open, COLORS.open],
      ['Положили в корзину', w.cart, COLORS.cart],
      ['Заказали', w.orders, COLORS.orders],
      ['Выкупили', w.buyouts, COLORS.buyouts],
    ];
    const fmax = Math.max(1, w.open);
    const funnelHtml = funnelSteps
      .map(
        ([label, v, color], i) => `
        ${i > 0 ? `<div class="conv">${i === 1 ? `конверсия ${pct(w.cartConv)}` : i === 2 ? `конверсия ${pct(w.orderConv)}` : `выкуп ${pct(w.buyoutPct, 0)}`}</div>` : ''}
        <div class="step"><div>${label}</div><svg viewBox="0 0 100 10" preserveAspectRatio="none" height="18" width="100%"><rect x="0" y="0" height="10" width="${Math.max(0.5, (v / fmax) * 100)}" fill="${color}" rx="1"/></svg><div class="num"><b>${n(v)}</b></div></div>`,
      )
      .join('');

    $app.innerHTML = `
      <p><a href="#/">← Сводка</a></p>
      <h1>${esc(s.title || s.vendorCode || nmId)}</h1>
      <p class="muted">Артикул WB <a href="https://www.wildberries.ru/catalog/${nmId}/detail.aspx" target="_blank" rel="noopener">${nmId}</a> · ${esc(s.vendorCode || '')} · <span class="dot ${s.status}"></span></p>
      <div class="kpis">
        <div class="kpi"><div class="label">Цена продавца</div><div class="value">${rub(s.snapshot.seller_price)}</div><div class="delta muted">до скидки ${rub(s.snapshot.price)} · скидка ${pct(s.snapshot.discount_pct, 0)}</div></div>
        <div class="kpi"><div class="label">Остаток на WB</div><div class="value">${n(s.snapshot.stocks_wb)}</div><div class="delta muted">${s.stockDays != null ? `хватит ~${s.stockDays} дн.` : ''}</div></div>
        <div class="kpi"><div class="label">Заказы за 7 дней</div><div class="value">${n(w.orders)}</div><div class="delta">${delta(s.changes.orders)}</div></div>
        <div class="kpi"><div class="label">${term('Маржа', 'Маржа с продажи')}</div><div class="value">${rub(u.profitPerUnit)}</div><div class="delta muted">${u.marginPct != null ? `${pct(u.marginPct)} от цены · ` : ''}до рекламы</div></div>
        <div class="kpi"><div class="label">${term('Доля маржи на рекламу')}</div><div class="value">${s.adShareOfMarginPct != null ? pct(s.adShareOfMarginPct, 0) : '—'}</div><div class="delta muted">${s.weekMargin != null ? `реклама ${rub(w.ads.spend)} из маржи ${rub(s.weekMargin)} за 7 дн.` : 'нет себестоимости или комиссии'}</div></div>
        <div class="kpi"><div class="label">Рейтинг</div><div class="value">${s.snapshot.feedback_rating ? n(s.snapshot.feedback_rating, 1) : '—'}</div><div class="delta muted">отзывов в базе: ${n(s.feedbacks.total)}</div></div>
      </div>
      <div class="grid two">
        <div class="panel"><h2>Воронка за 7 дней</h2>
          ${C.funnel([
            { label: 'Переходы в карточку', value: w.open, color: COLORS.open },
            { label: 'Положили в корзину', value: w.cart, color: COLORS.cart, convLabel: 'в корзину' },
            { label: 'Заказали', value: w.orders, color: COLORS.orders, convLabel: 'в заказ' },
            { label: 'Выкупили', value: w.buyouts, color: COLORS.buyouts, convLabel: 'выкуп' },
          ])}
          <p class="small muted">Органических показов WB по API не отдаёт — воронка начинается с переходов. Выкупы за 7 дней отстают от заказов: товар ещё едет.</p>
          <p class="small muted">Реклама за 7 дней: показы ${n(w.ads.views)}, клики ${n(w.ads.clicks)}, CTR ${pct(w.ads.ctr, 2)}, клик ${rub(w.ads.cpc)}, заказ через рекламу ${rub(w.ads.cpo)}, расход ${rub(w.ads.spend)}, ДРР ${pct(w.ads.drr)}.</p>
          ${(s.campaigns || []).length ? `<p>${s.campaigns.map((c) => `<a class="btn ghost small" href="#/ads?c=${c.advertId}">Реклама «${esc(c.name)}»: прогноз и факт →</a>`).join(' ')}</p>` : ''}
        </div>
        <div class="panel"><h2>Что требует внимания</h2>
          ${s.alerts.length ? `<ul class="alerts">${s.alerts.map((a) => `<li class="${a.level}">${esc(a.text)}</li>`).join('')}</ul>` : '<p class="muted">Всё спокойно.</p>'}
          <p><a class="btn" href="#/strategies?nm=${nmId}">Подобрать стратегию</a></p>
        </div>
      </div>
      ${d.launch ? `<h2 class="section-title">Прогноз запуска рекламы</h2>${launchHtml(d.launch, { open: true, targetDrrPct: d.targetDrrPct })}` : ''}
      <div class="panel"><h2>Переходы и заказы по дням</h2><div id="chFunnel"></div><p class="small muted">Фиолетовые отметки — записи из журнала действий (наведите на точку).</p></div>
      <div class="grid two">
        <div class="panel"><h2>Конверсии, %</h2><div id="chConv"></div></div>
        <div class="panel"><h2>Реклама</h2><div id="chAds"></div></div>
      </div>
      <div class="grid two">
        <div class="panel"><h2>Юнит-экономика</h2>
          ${unitTable(u)}
          <div class="kv">
            <div>Цена безубыточности</div><div class="num">${rub(u.breakEvenPrice)}</div>
            <div>Предельная реклама на продажу</div><div class="num">${rub(u.maxAdPerSale)}</div>
          </div>
          ${
            s.costSource === 'sheet'
              ? `<p class="small muted">Себестоимость — из таблицы «Финансы V3», лист «Себестоимость». Изменить: <a href="/management/costs/" target="_blank" rel="noopener">Менеджмент → Себестоимость</a>.</p>`
              : `<form class="form-row" id="costForm"><label>Себестоимость, ₽<br/><input type="number" min="0" step="0.01" id="costInput" value="${s.cost ?? ''}" /></label><button class="btn small" type="submit">Сохранить</button></form><p class="small muted">Артикула нет в таблице себестоимости — можно указать вручную.</p>`
          }
        </div>
        <div class="panel"><h2>Цена и остатки</h2><div id="chStock"></div></div>
      </div>
      <div class="grid two">
        <div class="panel"><h2>Поисковые запросы</h2>${renderSearch(d.search)}</div>
        <div class="panel"><h2>Последние отзывы</h2>${
          d.feedbacks.length
            ? d.feedbacks
                .slice(0, 8)
                .map(
                  (f) => `<div class="feedback"><span class="stars">${'★'.repeat(f.rating || 0)}</span> <span class="small muted">${esc(String(f.created_at || '').slice(0, 10))} ${f.answered ? '' : '· <b class="down">без ответа</b>'}</span><p>${esc(f.text || f.cons || f.pros || '(только оценка)')}</p></div>`,
                )
                .join('')
            : '<p class="empty">Отзывов в базе пока нет (собираются раз в сутки).</p>'
        }</div>
      </div>
      <div class="grid two">
        <div class="panel"><h2>Стратегии по товару</h2>${
          d.plans.length
            ? `<table class="data"><tbody>${d.plans.map((p) => `<tr><td>${esc(p.title)}</td><td>${statusTag(p.status)}</td><td class="small muted">${esc(p.start_date || '')}</td></tr>`).join('')}</tbody></table>`
            : '<p class="empty">Пока нет. Выберите стратегию на вкладке «Стратегии».</p>'
        }</div>
        <div class="panel"><h2>Журнал действий</h2>
          <form class="form-row" id="jForm"><input type="date" id="jDate" value="${esc(todayStr())}" /><input class="grow" id="jText" placeholder="Что сделали: сменили фото, цену, запустили рекламу…" /><button class="btn small" type="submit">Добавить</button></form>
          ${d.journal.filter((j) => j.nm_id === nmId).length ? `<ul class="plain">${d.journal.filter((j) => j.nm_id === nmId).slice(0, 10).map((j) => `<li><span class="muted">${esc(j.date)}</span> ${esc(j.text)}</li>`).join('')}</ul>` : '<p class="empty">Записей нет.</p>'}
        </div>
      </div>`;

    C.line(document.getElementById('chFunnel'), {
      labels,
      markers,
      series: [
        { name: 'Переходы', values: d.series.map((x) => x.open), color: COLORS.open },
        { name: 'Заказы', values: d.series.map((x) => x.orders), color: COLORS.orders, axis: 'right' },
      ],
    });
    C.line(document.getElementById('chConv'), {
      labels,
      markers,
      height: 200,
      series: [
        { name: 'В корзину', values: d.series.map((x) => x.cartConv), color: COLORS.cart },
        { name: 'В заказ', values: d.series.map((x) => x.orderConv), color: COLORS.orders },
      ],
    });
    C.bars(document.getElementById('chAds'), {
      labels,
      height: 200,
      series: [
        { name: 'Расход, ₽', values: d.series.map((x) => x.adSpend), color: COLORS.spend },
        { name: 'Клики', values: d.series.map((x) => x.adClicks), color: COLORS.open },
      ],
    });
    C.line(document.getElementById('chStock'), {
      labels,
      height: 200,
      series: [
        { name: 'Цена продавца, ₽', values: d.series.map((x) => x.price), color: COLORS.orders },
        { name: 'Остаток, шт.', values: d.series.map((x) => x.stocks), color: COLORS.buyouts, axis: 'right' },
      ],
    });
    document.getElementById('costForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`products/${nmId}`, { method: 'PUT', body: { cost_per_unit: document.getElementById('costInput').value } });
        toast('Себестоимость сохранена');
        viewProduct(nmId);
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('jForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('journal', { method: 'POST', body: { nmId, date: document.getElementById('jDate').value, text: document.getElementById('jText').value } });
        viewProduct(nmId);
      } catch (err) {
        toast(err.message);
      }
    });
  }

  function renderSearch(search) {
    if (!search) return '<p class="empty">Нет данных. Позиции и поисковые запросы WB отдаёт только с подпиской «Джем».</p>';
    return `<p class="small muted">За ${esc(search.date)} · средняя позиция ${n(search.avgPosition, 1)} · видимость ${pct(search.visibility, 0)}</p>
      <div class="table-wrap"><table class="data"><thead><tr><th>Запрос</th><th class="num">Частота</th><th class="num">Позиция</th><th class="num">Переходы</th><th class="num">Заказы</th></tr></thead>
      <tbody>${search.queries.slice(0, 12).map((q) => `<tr><td>${esc(q.text)}</td><td class="num">${n(q.frequency)}</td><td class="num">${n(q.avgPosition)}</td><td class="num">${n(q.openCard)}</td><td class="num">${n(q.orders)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  function statusTag(s) {
    const map = { draft: ['черновик', 'grey'], active: ['идёт', 'green'], done: ['завершена', 'grey'], cancelled: ['отменена', 'grey'] };
    const [t, c] = map[s] || [s, 'grey'];
    return `<span class="tag ${c}">${t}</span>`;
  }
  function todayStr() {
    return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  }

  // ---------- Стратегии ----------
  async function viewStrategies(params) {
    setActiveTab('strategies');
    $app.innerHTML = '<p class="muted">Загрузка…</p>';
    if (!state.strategies) state.strategies = (await api('strategies')).strategies;
    const ov = state.overview || (await api('overview'));
    state.overview = ov;
    const products = ov.products;
    const nmId = Number(params.get('nm')) || products[0]?.nmId;
    const key = params.get('s') || state.strategies[0].key;
    const strategy = state.strategies.find((x) => x.key === key) || state.strategies[0];
    const plansData = await api('plans');

    $app.innerHTML = `
      <h1>Стратегии</h1>
      <p class="muted">Выберите товар и стратегию, подвиньте параметры — справа прогноз на 30 дней в сравнении с «как сейчас». Параметры с пометкой «допущение» — наши предположения об эффекте; после запуска сверяем их с фактом.</p>
      <div class="form-row"><label>Товар<br/><select id="selNm">${products.map((p) => `<option value="${p.nmId}" ${p.nmId === nmId ? 'selected' : ''}>${esc(shortTitle(p.title, p.vendorCode))} · ${p.nmId}</option>`).join('')}</select></label>
        <button class="btn ghost" id="btnCompare" type="button">Сравнить все стратегии</button></div>
      <div id="compareBox"></div>
      <div class="grid side">
        <div class="strategy-list">${state.strategies
          .map((s) => `<div class="strategy-card ${s.key === strategy.key ? 'active' : ''}" data-key="${s.key}"><div class="stage">${esc(s.stage)}</div><div class="name">${esc(s.name)}</div><div class="small muted">${esc(s.summary)}</div></div>`)
          .join('')}</div>
        <div>
          <div class="panel">
            <h2>${esc(strategy.name)}</h2>
            <p>${esc(strategy.summary)}</p>
            <p><b>Когда применять:</b> ${esc(strategy.whenToUse)}</p>
            <div class="grid two">
              <div><h3>Шаги</h3><ul class="plain">${strategy.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
              <div><h3>Условия входа</h3><ul class="plain">${strategy.entry.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
                   <h3>Когда остановить</h3><ul class="plain">${strategy.stop.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
            </div>
            <p class="small muted"><b>Риски:</b> ${esc(strategy.risks)}</p>
            ${['ads_cpc', 'ads_cpm', 'combo'].includes(strategy.key) ? (() => {
              const camps = (products.find((p) => p.nmId === nmId)?.campaigns || []);
              return camps.length
                ? `<p class="ok-line">Сейчас по этому товару идёт реклама: ${camps.map((c) => `<a href="#/ads?c=${c.advertId}">«${esc(c.name)}»</a> (${c.paymentType === 'cpm' ? 'оплата за показы' : 'оплата за клик'}${c.bid != null ? `, ставка ${n(c.bid, 1)} ₽` : ''})`).join(', ')}. Точный разбор кампании — прогноз, факт и советы — на вкладке «Реклама».</p>`
                : '<p class="small muted">Рекламных кампаний по этому товару пока нет. Когда запустите кампанию в кабинете WB, она появится здесь и на вкладке «Реклама» после ближайшего сбора данных.</p>';
            })() : ''}
          </div>
          <div class="grid two">
            <div class="panel"><h3>Параметры</h3><div id="params">${strategy.params
              .map(
                (p) => `<div class="param ${p.kind === 'assumption' ? 'assumption' : ''}"><div class="row"><span>${esc(p.label)}</span><b><span id="v_${p.key}">${n(p.default, 2)}</span> ${esc(p.unit)}</b></div>
                <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.default}" data-key="${p.key}" />
                <div class="hint">${esc(p.hint)}</div></div>`,
              )
              .join('')}</div></div>
            <div class="panel"><h3>Прогноз на 30 дней</h3><div id="simResult"><p class="muted">Считаю…</p></div></div>
          </div>
          <div class="panel"><h3>Заказы по дням: как сейчас и со стратегией</h3><div id="chSim"></div>
            <div class="form-row"><input class="grow" id="planNote" placeholder="Заметка к плану (необязательно)" /><button class="btn" id="btnSavePlan" type="button">Сохранить как план</button></div>
          </div>
        </div>
      </div>
      <div class="panel"><h2>Планы</h2><div id="plansBox">${renderPlans(plansData.plans)}</div></div>`;

    const go = (nm, k) => (location.hash = `#/strategies?nm=${nm}&s=${k}`);
    document.getElementById('selNm').addEventListener('change', (e) => go(e.target.value, strategy.key));
    $app.querySelectorAll('.strategy-card').forEach((c) => c.addEventListener('click', () => go(nmId, c.dataset.key)));
    const getParams = () => Object.fromEntries([...$app.querySelectorAll('#params input[type=range]')].map((i) => [i.dataset.key, Number(i.value)]));
    let timer;
    $app.querySelectorAll('#params input[type=range]').forEach((inp) =>
      inp.addEventListener('input', () => {
        document.getElementById(`v_${inp.dataset.key}`).textContent = n(Number(inp.value), 2);
        clearTimeout(timer);
        timer = setTimeout(runSim, 250);
      }),
    );
    async function runSim() {
      try {
        const r = await api('simulate', { method: 'POST', body: { nmId, strategyKey: strategy.key, params: getParams(), days: 30 } });
        renderSim(r);
      } catch (err) {
        document.getElementById('simResult').innerHTML = `<p class="error">${esc(err.message)}</p>`;
      }
    }
    function renderSim(r) {
      const b = r.base.totals;
      const sc = r.scenario.totals;
      const row = (label, a, c, f = n, better = 'up') => {
        const diff = a != null && c != null ? c - a : null;
        const cls = diff == null || diff === 0 || better === 'none' ? '' : (diff > 0) === (better === 'up') ? 'up' : 'down';
        return `<tr><td>${label}</td><td class="num">${f(a)}</td><td class="num"><b>${f(c)}</b></td><td class="num ${cls}">${diff == null ? '' : (diff > 0 ? '+' : '') + f(diff)}</td></tr>`;
      };
      document.getElementById('simResult').innerHTML = `
        ${r.warnings.map((w) => `<div class="warn small">${esc(w)}</div>`).join('')}
        <table class="compare"><thead><tr><th></th><th class="num">Как сейчас</th><th class="num">Со стратегией</th><th class="num">Разница</th></tr></thead><tbody>
          ${row('Переходы', b.opens, sc.opens)}
          ${row('Корзины', b.carts, sc.carts)}
          ${row('Заказы', b.orders, sc.orders)}
          ${row('Выкупы', b.buyouts, sc.buyouts)}
          ${row('Цена продавца', b.price, sc.price, rub, 'none')}
          ${row('Выручка с выкупов', b.revenue, sc.revenue, rub)}
          ${row('Расходы на продвижение', b.spend, sc.spend, rub, 'down')}
          ${row('Прибыль после продвижения', b.profit, sc.profit, rub)}
          ${row('ДРР', b.drr, sc.drr, (v) => pct(v), 'down')}
        </tbody></table>
        <p class="small muted">${sc.costPerExtraOrder != null ? `Каждый дополнительный заказ обходится в ${rub(sc.costPerExtraOrder)} продвижения. ` : ''}База — средние за 14 дней: ${n(r.baseline.organicOpensPerDay, 1)} бесплатных переходов в день, конверсия в корзину ${pct(r.baseline.cartConv * 100)}, в заказ ${pct(r.baseline.orderConv * 100)}.</p>`;
      C.line(document.getElementById('chSim'), {
        labels: r.scenario.daily.map((x) => x.date || `день ${x.day}`),
        series: [
          { name: 'Как сейчас', values: r.base.daily.map((x) => x.orders), color: COLORS.grey, dashed: true },
          { name: 'Со стратегией', values: r.scenario.daily.map((x) => x.orders), color: COLORS.orders },
        ],
      });
    }
    runSim();

    document.getElementById('btnSavePlan').addEventListener('click', async () => {
      try {
        await api('plans', { method: 'POST', body: { nmId, strategyKey: strategy.key, params: getParams(), note: document.getElementById('planNote').value } });
        toast('План сохранён как черновик. Запустите его, когда начнёте действовать.');
        const pd = await api('plans');
        document.getElementById('plansBox').innerHTML = renderPlans(pd.plans);
        bindPlans();
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('btnCompare').addEventListener('click', async () => {
      const box = document.getElementById('compareBox');
      box.innerHTML = '<p class="muted">Считаю…</p>';
      try {
        const r = await api('compare', { method: 'POST', body: { nmId, days: 30 } });
        const base = r.results[0]?.base;
        box.innerHTML = `<div class="panel"><h3>Все стратегии с параметрами по умолчанию, 30 дней</h3><div class="table-wrap"><table class="data"><thead><tr><th>Стратегия</th><th class="num">Заказы</th><th class="num">Выкупы</th><th class="num">Расходы</th><th class="num">Прибыль</th><th class="num">ДРР</th><th class="num">Цена доп. заказа</th></tr></thead><tbody>
          <tr><td class="muted">Как сейчас</td><td class="num">${n(base?.orders)}</td><td class="num">${n(base?.buyouts)}</td><td class="num">${rub(base?.spend)}</td><td class="num">${rub(base?.profit)}</td><td class="num">${pct(base?.drr)}</td><td></td></tr>
          ${r.results.map((x) => `<tr class="clickable" data-key="${x.key}"><td>${esc(x.name)}</td><td class="num">${n(x.totals.orders)}</td><td class="num">${n(x.totals.buyouts)}</td><td class="num">${rub(x.totals.spend)}</td><td class="num"><b>${rub(x.totals.profit)}</b></td><td class="num">${pct(x.totals.drr)}</td><td class="num">${rub(x.totals.costPerExtraOrder)}</td></tr>`).join('')}
        </tbody></table></div><p class="small muted">Это оценка по допущениям. Нажмите на строку, чтобы открыть стратегию и подстроить параметры.</p></div>`;
        box.querySelectorAll('tr[data-key]').forEach((tr) => tr.addEventListener('click', () => go(nmId, tr.dataset.key)));
      } catch (err) {
        box.innerHTML = `<p class="error">${esc(err.message)}</p>`;
      }
    });
    bindPlans();
  }

  function renderPlans(plans) {
    if (!plans.length) return '<p class="empty">Планов пока нет. Подберите стратегию выше и нажмите «Сохранить как план».</p>';
    return `<div class="table-wrap"><table class="data"><thead><tr><th>Товар</th><th>Стратегия</th><th>Статус</th><th>Прогноз за 30 дн.</th><th>План против факта</th><th></th></tr></thead><tbody>${plans
      .map((p) => {
        const pr = p.progress;
        return `<tr>
          <td><div class="trunc">${esc(shortTitle(p.productTitle, ''))}</div><div class="small muted">${p.nmId}</div></td>
          <td>${esc(p.title)}<div class="small muted">${esc(paramText(p))}</div>${p.note ? `<div class="small">${esc(p.note)}</div>` : ''}</td>
          <td>${statusTag(p.status)}<div class="small muted">${p.startDate ? `с ${esc(p.startDate)}` : ''}</div></td>
          <td class="small">заказов ${n(p.totals?.orders)} (сейчас ${n(p.baseTotals?.orders)})<br/>прибыль ${rub(p.totals?.profit)}</td>
          <td>${pr ? `<div class="small">план ${n(pr.cumPlan)} · факт ${n(pr.cumFact)} заказов</div><div class="progress"><div data-w="${pr.progress ?? 0}"></div></div><div class="small muted">${pct(pr.progress, 0)} плана</div>` : '<span class="muted small">—</span>'}</td>
          <td>${
            p.status === 'draft'
              ? `<input type="date" class="small" data-start="${p.id}" value="${todayStr()}" /> <button class="btn small" data-act="activate" data-id="${p.id}">Запустить</button> <button class="btn small danger" data-act="delete" data-id="${p.id}">Удалить</button>`
              : p.status === 'active'
                ? `<button class="btn small ghost" data-act="done" data-id="${p.id}">Завершить</button> <button class="btn small danger" data-act="cancelled" data-id="${p.id}">Отменить</button>`
                : ''
          }</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
  }

  function paramText(plan) {
    const st = (state.strategies || []).find((x) => x.key === plan.strategyKey);
    return Object.entries(plan.params)
      .map(([k, v]) => {
        const def = st?.params.find((x) => x.key === k);
        return def ? `${def.label}: ${n(v, 2)} ${def.unit}` : `${k}: ${v}`;
      })
      .join(' · ');
  }

  function bindPlans() {
    const box = document.getElementById('plansBox');
    if (!box) return;
    applyWidths(box);
    box.querySelectorAll('button[data-act]').forEach((b) =>
      b.addEventListener('click', async () => {
        const id = b.dataset.id;
        const act = b.dataset.act;
        try {
          if (act === 'activate') {
            const start = box.querySelector(`input[data-start="${id}"]`)?.value;
            await api(`plans/${id}/activate`, { method: 'POST', body: { startDate: start } });
            toast('Стратегия запущена. Запись добавлена в журнал.');
          } else if (act === 'delete') {
            if (!confirm('Удалить черновик плана?')) return;
            await api(`plans/${id}`, { method: 'DELETE' });
          } else {
            if (!confirm(act === 'done' ? 'Отметить стратегию завершённой?' : 'Отменить стратегию?')) return;
            await api(`plans/${id}/status`, { method: 'POST', body: { status: act } });
          }
          const pd = await api('plans');
          box.innerHTML = renderPlans(pd.plans);
          bindPlans();
        } catch (err) {
          toast(err.message);
        }
      }),
    );
  }

  // ---------- Журнал ----------

  // ---------- Реклама: каждая кампания — прогноз, факт, советы, калькулятор ----------
  // Прогноз запуска рекламы для товара без кампании (общий блок: вкладка «Реклама» и страница товара)
  function launchHtml(l, { open = false, targetDrrPct = null } = {}) {
    const g = l.range;
    const b = l.budget;
    const levelCls = { critical: 'critical', warning: 'warning' };
    const pr = (o) => (o ? `${n(o.orders, 1)} зак. · <span class="${o.profit < 0 ? 'down' : ''}">${rub(o.profit)}</span>` : '—');
    const ref = l.cpcReference;
    const title = esc(shortTitle(l.product.title, l.product.vendorCode) || l.nmId);
    const head = g
      ? `безопасная ставка <b>${l.bids.safe != null ? `${n(l.bids.safe, 1)} ₽` : 'нет'}</b> · безубыточная ${n(l.bids.breakEven, 1)} ₽`
      : 'не посчитать';
    return `<details class="panel launch"${open ? ' open' : ''}><summary><b>${title}</b> <span class="small muted">${l.nmId} · ${head}</span></summary>
      ${l.warnings.length ? `<ul class="alerts">${l.warnings.map((w) => `<li class="${levelCls[w.level] || 'info'}">${esc(w.text)}</li>`).join('')}</ul>` : ''}
      ${g ? `
      <p class="small muted">Всё из ваших данных; чего WB заранее не знает никто — сколько возьмёт аукцион за клик. После запуска кампания подхватится сама (в течение часа), прогноз запомнится, а дальше расчёт будет подстраиваться под факт кликов и заказов.</p>
      <table class="data compact"><tbody>
        <tr><td>${term('Маржа', 'Маржа с заказа')} <span class="small muted">(маржа с продажи × выкуп ${l.unit.buyoutLow != null ? `${pct(l.unit.buyoutLow, 0)}…${pct(l.unit.buyoutHigh, 0)}` : pct(l.unit.buyoutPct, 0)})</span></td><td class="num">${rub(g.pess.profitPerOrder)} … ${rub(g.opt.profitPerOrder)}</td></tr>
        <tr><td>${term('CR', 'Конверсия клика в заказ')} <span class="small muted">(${esc(l.cr.source)})</span></td><td class="num"><b>${pct(l.cr.low * 100, 1)} … ${pct(l.cr.high * 100, 1)}</b><div class="small muted">ожидаемо ${pct(l.cr.value * 100, 1)}</div></td></tr>
        <tr><td><b>Безопасная ставка</b> <span class="small muted">(в плюс даже в худшем варианте)</span></td><td class="num"><b>${l.bids.safe != null ? `${n(l.bids.safe, 1)} ₽` : 'нет'}</b></td></tr>
        <tr><td>${term('Безубыточная ставка')} <span class="small muted">(при ожидаемой конверсии; выше — в минус)</span></td><td class="num">${n(l.bids.breakEven, 1)} ₽</td></tr>
        <tr><td>Ставка под цель ДРР ${pct(targetDrrPct, 0)}</td><td class="num">${n(l.bids.target, 1)} ₽</td></tr>
        <tr><td>Цена клика в ваших кампаниях <span class="small muted">(ориентир: столько брал аукцион за ваши другие товары за 30 дней)</span></td><td class="num">${ref.avg != null ? `${n(ref.min, 2)} … ${n(ref.max, 2)} ₽` : 'кампаний пока нет'}</td></tr>
      </tbody></table>
      <h3>Если клик обойдётся в ${n(l.planBid, 1)} ₽</h3>
      <p class="small muted">${esc(l.planBidSource)}.</p>
      <table class="data compact"><thead><tr><th></th><th class="num">Худший</th><th class="num">Ожидаемый</th><th class="num">Лучший</th></tr></thead><tbody>
        <tr><td><b>Прибыль со 100 кликов</b></td><td class="num"><b class="${g.pess.profitPer100Clicks < 0 ? 'down' : ''}">${rub(g.pess.profitPer100Clicks)}</b></td><td class="num"><b class="${g.base.profitPer100Clicks < 0 ? 'down' : ''}">${rub(g.base.profitPer100Clicks)}</b></td><td class="num"><b>${rub(g.opt.profitPer100Clicks)}</b></td></tr>
        <tr><td>Заказ с рекламы стоит</td><td class="num">${rub(g.pess.costPerOrder)}</td><td class="num">${rub(g.base.costPerOrder)}</td><td class="num">${rub(g.opt.costPerOrder)}</td></tr>
        <tr><td>${term('Доля маржи на рекламу')}</td><td class="num">${pct(g.pess.adShareOfMarginPct, 0)}</td><td class="num">${pct(g.base.adShareOfMarginPct, 0)}</td><td class="num">${pct(g.opt.adShareOfMarginPct, 0)}</td></tr>
      </tbody></table>
      ${b ? `<h3>Сколько закладывать в день</h3><div class="table-wrap"><table class="data compact"><thead><tr><th class="num">Бюджет в день</th><th class="num">Кликов</th><th class="num">Худший: заказы · прибыль</th><th class="num">Ожидаемый</th><th class="num">Лучший</th><th class="num">Остатка хватит</th></tr></thead><tbody>
        ${b.rows.map((r) => `<tr><td class="num">${rub(r.budget)}</td><td class="num">${n(r.clicks)}</td><td class="num">${pr(r.pess)}</td><td class="num">${pr(r.base)}</td><td class="num">${pr(r.opt)}</td><td class="num">${r.stockDays != null ? `~${n(r.stockDays)} дн.` : '—'}</td></tr>`).join('')}
      </tbody></table></div><p class="small muted">Если WB продаст столько кликов при этой цене — зависит от спроса и конкурентов, видно только по факту.</p>` : ''}
      ${l.test ? `<p class="ok-line small"><b>План проверки:</b> ставка до ${n(l.bids.safe ?? l.planBid, 1)} ₽, первые ${n(l.test.clicks)} кликов ≈ <b>${rub(l.test.spend)}</b> — это максимум риска. Если за 100 кликов будет хотя бы <b>${n(l.test.needOrders)}</b> заказ(а) (конверсия от ${pct(l.test.needCrPct, 1)}) — продолжать; меньше — снизить ставку или остановить и чинить карточку.</p>` : ''}
      ` : '<p class="muted">Прогноз не посчитать: не хватает данных (см. выше).</p>'}
    </details>`;
  }

  async function viewAds(params) {
    setActiveTab('ads');
    $app.innerHTML = '<p class="muted">Загрузка…</p>';
    const d = await api('ads');
    const focus = Number(params.get('c')) || null;
    const items = focus ? [...d.items.filter((x) => x.campaign.advertId === focus), ...d.items.filter((x) => x.campaign.advertId !== focus)] : d.items;
    const launchBlock = (d.launch || []).length
      ? `<h2 class="section-title">Прогноз запуска рекламы — товары без кампании</h2>
         <p class="muted small">Для каждого отслеживаемого товара без рекламы: какую ставку поставить, чтобы не уйти в минус, и что это даст. Нажмите на товар, чтобы раскрыть.</p>
         ${d.launch.map((l) => launchHtml(l, { targetDrrPct: d.targetDrrPct })).join('')}`
      : '';
    if (!items.length) {
      $app.innerHTML = `<h1>Реклама</h1><div class="panel"><p>Рекламных кампаний пока не видно.</p>
        <p class="muted">Кампании подтягиваются из кабинета WB при каждом сборе данных (сами, раз в час; «Обновить сейчас» — если нужно немедленно). Нужна категория токена «Продвижение».
        Товары с действующей рекламой отслеживаются автоматически, даже без галочки «Воронка WB».</p></div>${launchBlock}`;
      return;
    }
    const r1 = (v, dgt = 1) => n(v, dgt);
    const bidUnit = (c) => (c.paymentType === 'cpm' ? '₽ за 1000 показов' : '₽ за клик');
    const levelCls = { critical: 'critical', warning: 'warning', info: 'info', good: 'good' };

    const econTable = (it) => `${unitTable(it.unit)}
      <p class="small">Потолок ДРР: <b>${pct(it.economics.breakEvenDrrPct)}</b> — прибыль с заказа в процентах от цены. Реклама дороже — каждый заказ в минус.</p>`;

    // Коридор ставок и план бюджета: худший / ожидаемый / лучший вариант по реальным данным (диапазон 90%)
    const corridorHtml = (it) => {
      const g = it.range;
      const e = it.economics;
      const b = it.budget;
      const c = it.campaign;
      if (!g) return `<div class="panel corridor"><h3>Коридор ставок и бюджет</h3><p class="muted">Нет данных о конверсии — коридор появится после первых кликов.</p></div>`;
      const bidCell = (v) => (v == null ? '—' : `${n(v, 1)} ${c.paymentType === 'cpm' ? '₽/1000' : '₽'}`);
      const pr = (o) => (o ? `${n(o.orders, 1)} зак. · <span class="${o.profit < 0 ? 'down' : ''}">${rub(o.profit)}</span>` : '—');
      return `<div class="panel corridor"><h3>Коридор ставок и бюджет — по реальным данным</h3>
        <p class="small muted">Конверсия клика в заказ <b>${pct(g.crLow * 100, 1)} … ${pct(g.crHigh * 100, 1)}</b> (${esc(it.inputs.crSource)}),
          выкуп <b>${g.buyoutLow != null ? `${pct(g.buyoutLow, 0)} … ${pct(g.buyoutHigh, 0)}` : pct(it.unit.buyoutPct, 0)}</b> (${esc(it.unit.buyoutSource || '—')}).
          Это диапазон, в котором настоящая цифра лежит с вероятностью 90%: чем больше кликов и заказов, тем он уже.</p>
        <div class="table-wrap"><table class="data compact"><thead><tr><th></th><th class="num">Худший</th><th class="num">Ожидаемый</th><th class="num">Лучший</th></tr></thead><tbody>
          <tr><td>Маржа с заказа (с учётом выкупа)</td><td class="num">${rub(g.pess.profitPerOrder)}</td><td class="num">${rub(e.profitPerOrder)}</td><td class="num">${rub(g.opt.profitPerOrder)}</td></tr>
          <tr><td>Заказ с рекламы стоит при нынешней ставке</td><td class="num">${rub(g.pess.costPerOrder)}</td><td class="num">${rub(e.costPerOrder)}</td><td class="num">${rub(g.opt.costPerOrder)}</td></tr>
          <tr><td><b>Прибыль со 100 кликов</b> <span class="small muted">(конверсия × маржа с заказа − цена клика, × 100)</span></td><td class="num"><b class="${g.pess.profitPer100Clicks < 0 ? 'down' : ''}">${rub(g.pess.profitPer100Clicks)}</b></td><td class="num"><b class="${e.profitPer100Clicks < 0 ? 'down' : ''}">${rub(e.profitPer100Clicks)}</b></td><td class="num"><b class="${g.opt.profitPer100Clicks < 0 ? 'down' : ''}">${rub(g.opt.profitPer100Clicks)}</b></td></tr>
          <tr><td>Прибыль с заказа после рекламы</td><td class="num">${rub(g.pess.profitPerOrderAfterAds)}</td><td class="num">${rub(e.profitPerOrderAfterAds)}</td><td class="num">${rub(g.opt.profitPerOrderAfterAds)}</td></tr>
          <tr><td>${term('Безубыточная ставка')}</td><td class="num">${bidCell(g.pess.breakEvenBid)}</td><td class="num">${bidCell(e.breakEvenBid)}</td><td class="num">${bidCell(g.opt.breakEvenBid)}</td></tr>
          <tr><td>Ставка под цель ДРР ${pct(d.targetDrrPct, 0)}</td><td class="num">${bidCell(g.pess.targetBid)}</td><td class="num">${bidCell(e.targetBid)}</td><td class="num">${bidCell(g.opt.targetBid)}</td></tr>
        </tbody></table></div>
        ${g.pess.breakEvenBid == null ? '<p class="warn small">Безубыточную ставку не посчитать: в юнит-экономике не хватает данных (см. «Из чего прибыль с заказа»).</p>' : ''}
        <ul class="plain corridor-zones${g.pess.breakEvenBid == null ? ' hidden' : ''}">
          <li><span class="tag green">до ${bidCell(g.pess.breakEvenBid)}</span> безопасно: в плюс даже в худшем варианте</li>
          <li><span class="tag">${bidCell(g.pess.breakEvenBid)} … ${bidCell(e.breakEvenBid)}</span> в плюс при ожидаемой конверсии, но риск уйти в минус</li>
          <li><span class="tag red">выше ${bidCell(e.breakEvenBid)}</span> в минус при ожидаемой конверсии</li>
          <li class="small muted">Ставки посчитаны так, будто WB спишет всю ставку: при другой ставке доля списания неизвестна, но больше ставки WB не берёт. Сейчас при ставке ${bidCell(it.inputs.bid)} WB списывает ${n(it.inputs.chargeRatio * 100, 0)}% (${esc(it.inputs.chargeSource)}) — это ваш дополнительный запас.</li>
        </ul>
        ${b ? `<h3>Сколько закладывать в день</h3>
        <div class="table-wrap"><table class="data compact"><thead><tr><th class="num">Бюджет в день</th><th class="num">Кликов</th><th class="num">Худший: заказы · прибыль</th><th class="num">Ожидаемый</th><th class="num">Лучший</th><th class="num">Остатка хватит</th></tr></thead><tbody>
          ${b.rows.map((r) => `<tr${r.current ? ' class="current"' : ''}><td class="num">${rub(r.budget)}${r.current ? ' <span class="small muted">сейчас</span>' : ''}</td><td class="num">${n(r.clicks)}</td><td class="num">${pr(r.pess)}</td><td class="num">${pr(r.base)}</td><td class="num">${pr(r.opt)}</td><td class="num">${r.stockDays != null ? `~${n(r.stockDays)} дн.` : '—'}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="small muted">При нынешней ставке (клик ≈ ${n(b.cpc, 2)} ₽), если WB тратит бюджет полностью. Прибыль — после рекламы и всех расходов WB, в день. Сколько кликов WB продаст при большем бюджете, зависит от спроса и ставки конкурентов — это проверяется только запуском.</p>
        ${b.test ? `<p class="small"><b>Проверка:</b> до надёжной конверсии нужно ещё ${n(b.test.clicks)} кликов ≈ <b>${rub(b.test.spend)}</b>. Это максимум, который можно потерять, даже если заказов не будет совсем.</p>` : ''}` : ''}
      </div>`;
    };

    const clickTable = (it) => {
      const i = it.inputs;
      const e = it.economics;
      const c = it.campaign;
      const rec = it.recommended;
      return `
        <table class="data compact"><tbody>
          <tr><td>${term('Ставка', 'Ставка в кабинете')}</td><td class="num">${r1(i.bid)} ${bidUnit(c)}</td></tr>
          <tr><td>${term('CPC', 'Цена клика (CPC)')} <span class="small muted">(${esc(i.chargeSource)}${c.paymentType === 'cpm' ? `; CTR ${i.ctr != null ? pct(i.ctr * 100, 2) : '—'} — ${esc(i.ctrSource)}` : ''})</span></td><td class="num">${r1(e.cpc, 2)} ₽</td></tr>
          <tr><td>${term('CR', 'Конверсия клика в заказ (CR)')} <span class="small muted">(${esc(i.crSource)})</span></td><td class="num">${pct(e.cr, 2)}</td></tr>
          <tr><td>${term('CPO', 'Заказ с рекламы стоит (CPO)')} <span class="small muted">(цена клика ÷ конверсия)</span></td><td class="num">${rub(e.costPerOrder)}</td></tr>
          <tr><td>${term('ДРР')} <span class="small muted">(цена клика ÷ (конверсия × цена))</span></td><td class="num"><b>${pct(e.drrPct)}</b> <span class="small muted">цель ${pct(d.targetDrrPct, 0)}</span></td></tr>
          <tr><td>${term('Доля маржи на рекламу')} <span class="small muted">(заказ с рекламы ÷ маржа с заказа)</span></td><td class="num"><b class="${e.adShareOfMarginPct >= 100 ? 'bad' : ''}">${e.adShareOfMarginPct != null ? pct(e.adShareOfMarginPct, 0) : '—'}</b> <span class="small muted">маржа с заказа ${rub(e.profitPerOrder)}</span></td></tr>
          <tr><td>Прибыль с заказа после рекламы</td><td class="num"><b class="${e.profitPerOrderAfterAds != null && e.profitPerOrderAfterAds < 0 ? 'bad' : ''}">${rub(e.profitPerOrderAfterAds)}</b> <span class="small muted">маржа ${pct(e.marginAfterAdsPct)}</span></td></tr>
          <tr><td>${term('Безубыточная ставка')} <span class="small muted">(выше — каждый заказ в минус)</span></td><td class="num">${r1(e.breakEvenBid)} ${bidUnit(c)}</td></tr>
          <tr><td>Ставка под цель ДРР ${pct(d.targetDrrPct, 0)}</td><td class="num">${r1(e.targetBid)} ${bidUnit(c)}</td></tr>
          ${rec ? `<tr><td>Рекомендации WB <span class="small muted">(конкурентная / лидеры / топ-2)</span></td><td class="num">${r1(rec.competitive)} / ${r1(rec.leaders)} / ${r1(rec.top2)} ₽</td></tr>` : ''}
        </tbody></table>`;
    };

    const perDayLine = (p, label) => (p ? `<p><b>${label}:</b> ${n(p.clicks, 1)} кликов → ${n(p.orders, 2)} заказа → расход ${rub(p.spend)}, выручка ${rub(p.revenue)}, прибыль ${rub(p.profit)} в день · за 7 дней ≈ ${n(p.orders * 7, 1)} заказа и ${rub(p.profit != null ? p.profit * 7 : null)} прибыли</p>` : '<p class="muted">Объём в день не оценить: нет дневного лимита, бюджета и факта кликов.</p>');

    const compareTable = (it) => {
      if (!it.forecast) return '<p class="muted">Прогноз появится при ближайшем сборе данных.</p>';
      const cmp = it.comparison;
      const head = `<p class="small muted">Прогноз от ${esc(String(it.forecast.createdAt).slice(0, 10))}: ${esc(it.forecast.reason || '')}. Факт — в среднем за день с этой даты (${n(it.factSinceForecast?.days)} дн.).</p>`;
      if (!cmp) return head + '<p class="muted">Факта после прогноза пока нет — сравнение появится после первых показов.</p>';
      return head + `<table class="data compact"><thead><tr><th></th><th class="num">Прогноз</th><th class="num">Факт</th><th class="num">Разница</th></tr></thead><tbody>
        ${cmp.map((r) => `<tr><td>${esc(r.label)}</td><td class="num">${n(r.plan, 2)}${r.unit ? ` ${r.unit}` : ''}</td><td class="num">${n(r.fact, 2)}${r.unit ? ` ${r.unit}` : ''}</td><td class="num ${r.good === false ? 'bad' : r.good ? 'good' : ''}">${r.deltaPct == null ? '—' : `${r.deltaPct > 0 ? '+' : ''}${r.deltaPct}%`}</td></tr>`).join('')}
      </tbody></table>`;
    };

    const scenarioTable = (rows, c) => `<table class="data compact"><thead><tr><th class="num">Ставка</th><th class="num">${term('CPC', 'Цена клика')}</th><th class="num">Клики/день</th><th class="num">Заказы/день</th><th class="num">Расход/день</th><th class="num">${term('ДРР')}</th><th class="num">Прибыль с заказа</th><th class="num">Прибыль/день</th></tr></thead><tbody>
      ${rows.map((s) => `<tr class="${s.current ? 'current' : ''}"><td class="num">${n(s.bid, 1)} ₽${s.current ? ' · сейчас' : ''}</td><td class="num">${n(s.cpc, 2)} ₽</td><td class="num">${n(s.perDay?.clicks, 1)}</td><td class="num">${n(s.perDay?.orders, 2)}</td><td class="num">${rub(s.perDay?.spend)}</td><td class="num ${s.drrPct != null && s.drrPct > d.targetDrrPct ? 'bad' : ''}">${pct(s.drrPct)}</td><td class="num ${s.profitPerOrderAfterAds != null && s.profitPerOrderAfterAds < 0 ? 'bad' : ''}">${rub(s.profitPerOrderAfterAds)}</td><td class="num">${rub(s.perDay?.profit)}</td></tr>`).join('')}
      </tbody></table><p class="small muted">Ставка — ${bidUnit(c)}. Клики при другой ставке — допущение: растут медленнее ставки (×2 ставка ≈ ×1,6 кликов) и не больше дневного бюджета. Конверсия и цена — как сейчас.</p>`;

    $app.innerHTML = `
      <h1>Реклама</h1>
      <p class="muted">По каждой кампании WB: из чего складывается прибыль, сколько стоит клик и заказ, прогноз при запуске и факт, что поменять. Расчёт по формулам юнит-экономики; комиссия — тариф WB по предмету или финотчёт, логистика — финотчёт или настройки. Допущения подписаны.</p>
      ${items.map((it, idx) => {
        const c = it.campaign;
        const f = it.fact;
        return `
        <section class="panel ad-card" data-idx="${idx}">
          <div class="ad-head">
            <div>
              <h2>${esc(shortTitle(it.product.title, it.product.vendorCode) || it.nmId)}</h2>
              <p class="muted">«${esc(c.name)}» · ${esc(c.paymentLabel)} · <span class="tag ${c.status === 9 ? 'green' : 'grey'}">${esc(c.statusLabel)}</span>${c.statusByFact ? ' <span class="small muted" title="WB по API отдаёт статус «на паузе», но бюджет кампании за последние часы уменьшился — значит, реклама идёт. Так бывает: в кабинете кампания активна.">(по расходу бюджета; WB по API пишет «пауза»)</span>' : ''}
                ${c.placements ? ` · ${[c.placements.search ? 'поиск' : '', c.placements.recommendations ? 'рекомендации' : ''].filter(Boolean).join(' и ')}` : ''}
                · создана ${c.createdAt ? esc(String(c.createdAt).slice(0, 10)) : '—'} · <a href="#/product/${it.nmId}">товар ${it.nmId}</a></p>
            </div>
            <div class="ad-kpis">
              <div><span class="muted small">Бюджет кампании</span><b>${rub(c.budgetTotal)}</b></div>
              <div><span class="muted small">Дневной лимит</span><b>${c.dailyLimit ? rub(c.dailyLimit) : 'нет'}</b></div>
              <div><span class="muted small">Остаток на WB</span><b>${n(it.product.stocks)}${it.product.stockDays != null ? ` · ~${it.product.stockDays} дн.` : ''}</b></div>
            </div>
          </div>
          <div class="ad-funnel">${C.funnel([
            { label: 'Показы', value: f.views, color: '#9b8ab8' },
            { label: 'Клики', value: f.clicks, color: COLORS.open, convLabel: 'CTR' },
            { label: 'Корзины', value: f.atbs, color: COLORS.cart, convLabel: 'в корзину' },
            { label: 'Заказы', value: f.orders, color: COLORS.orders, convLabel: 'в заказ' },
          ])}<p class="small muted">Факт кампании с ${esc(f.from || '')} по ${esc(f.to || '')}${f.orders && it.economics.profitPerOrder > 0 ? ` · реклама съела <b>${pct((f.spend / (f.orders * it.economics.profitPerOrder)) * 100, 0)}</b> маржи этих заказов` : ''}</p></div>
          <div class="metrics">
            <div class="metric"><div class="label">${term('Показы')}</div><div class="value">${n(f.views)}</div></div>
            <div class="metric"><div class="label">${term('Клики')}</div><div class="value">${n(f.clicks)}</div></div>
            <div class="metric"><div class="label">${term('CTR')}</div><div class="value">${pct(f.ctr, 2)}</div></div>
            <div class="metric"><div class="label">${term('CPC')}</div><div class="value">${f.cpc != null ? `${n(f.cpc, 2)} ₽` : '—'}</div></div>
            <div class="metric"><div class="label">${term('CPM')}</div><div class="value">${rub(f.cpm)}</div></div>
            <div class="metric"><div class="label">${term('Корзины')}</div><div class="value">${n(f.atbs)}</div></div>
            <div class="metric"><div class="label">${term('Заказы')}</div><div class="value">${n(f.orders)}</div>${f.otherOrders ? `<div class="small muted">в т. ч. ${n(f.otherOrders)} другие товары</div>` : ''}</div>
            <div class="metric"><div class="label">${term('CR')}</div><div class="value">${pct(f.cr, 2)}</div></div>
            <div class="metric"><div class="label">${term('Затраты')}</div><div class="value">${rub(f.spend)}</div></div>
            <div class="metric key"><div class="label">${term('CPO')}</div><div class="value">${rub(f.costPerOrder)}</div><div class="small muted">прибыль с заказа ${rub(it.economics.profitPerOrder)}</div></div>
            <div class="metric"><div class="label">${term('Сумма заказов')}</div><div class="value">${rub(f.orderSum)}</div></div>
            <div class="metric key"><div class="label">${term('ДРР')}</div><div class="value">${pct(f.drrWbPct)}</div><div class="small muted">от вашей цены ${pct(f.drrPct)} · потолок ${pct(it.economics.breakEvenDrrPct)}</div></div>
            <div class="metric"><div class="label">${term('ROAS')}</div><div class="value">${f.roas != null ? n(f.roas, 2) : '—'}</div></div>
          </div>
          <p class="small muted">Факт с ${esc(f.from)} по ${esc(f.to)} (${n(f.days)} дн. с данными), по последнему сбору данных. WB отдаёт статистику рекламы с задержкой до нескольких часов, поэтому в кабинете цифры могут быть свежее. Заказы — как в отчёте WB: вместе с заказами других ваших товаров после клика по рекламе.</p>
          <div class="grid two">
            <div><h3>Что сделать</h3><ul class="alerts">${it.recommendations.map((r) => `<li class="${levelCls[r.level] || 'info'}">${esc(r.text)}</li>`).join('') || '<li class="info">Пока нечего советовать.</li>'}</ul>
              <h3>Прогноз и факт</h3>${compareTable(it)}
              ${it.forecastHistory.length ? `<details><summary class="small">Прежние прогнозы (${it.forecastHistory.length})</summary><ul class="plain small">${it.forecastHistory.map((h) => `<li>${esc(String(h.createdAt).slice(0, 10))}: ${esc(h.reason)} → ДРР ${pct(h.drrPct)}${h.perDay ? `, ${n(h.perDay.orders, 2)} заказа/день` : ''}</li>`).join('')}</ul></details>` : ''}
            </div>
            <div><h3>Экономика клика сейчас</h3>${clickTable(it)}
              ${perDayLine(it.economics.perDay, 'Ожидание в день при нынешних настройках')}
              <p class="small muted">Клики в день: ${esc(it.inputs.clicksSource || '—')}. Бюджет в день: ${it.inputs.dailyBudget ? `${rub(it.inputs.dailyBudget)} — ${esc(it.inputs.budgetSource)}` : 'неизвестен'}.</p>
            </div>
          </div>
          ${corridorHtml(it)}
          <details class="ad-more"><summary>Из чего прибыль с заказа (юнит-экономика)</summary>${econTable(it)}</details>
          <details class="ad-more" open><summary>Калькулятор: что будет, если поменять ставку или бюджет</summary>
            <div class="form-row calc">
              <label>Ставка, ${bidUnit(c)}<br/><input type="number" step="0.1" min="0" data-f="bid" value="${it.inputs.bid ?? ''}"/></label>
              <label>Бюджет в день, ₽<br/><input type="number" step="10" min="0" data-f="dailyBudget" value="${it.inputs.dailyBudget ?? ''}"/></label>
              <label>Конверсия клика в заказ, %<br/><input type="number" step="0.1" min="0" data-f="crPct" value="${it.economics.cr ?? ''}"/></label>
              ${c.paymentType === 'cpm' ? `<label>CTR, %<br/><input type="number" step="0.1" min="0" data-f="ctrPct" value="${it.inputs.ctr != null ? n(it.inputs.ctr * 100, 2).replace(',', '.') : ''}"/></label>` : ''}
              <button class="btn" type="button" data-calc="${idx}">Пересчитать</button>
            </div>
            <div class="calc-out" id="calcOut${idx}">${perDayLine(it.economics.perDay, 'Сейчас')}${scenarioTable(it.scenarios, c)}</div>
          </details>
        </section>`;
      }).join('')}
      ${launchBlock}
      <details class="panel glossary"><summary><b>Шпаргалка: что значат показатели рекламы</b></summary>
        <p class="small muted">Цепочка: показы → CTR → клики → CR → заказы. Затраты = клики × CPC. CPO = затраты ÷ заказы — сравнивайте с прибылью с заказа. Остальное подсказывает, где чинить.</p>
        <table class="data compact"><tbody>${['Показы', 'Клики', 'CTR', 'CPC', 'CPM', 'Корзины', 'Заказы', 'CR', 'Затраты', 'CPO', 'CPS', 'Сумма заказов', 'ДРР', 'ROAS', 'Позиция', 'Ставка', 'Безубыточная ставка']
          .map((k) => `<tr><td><b>${esc(k)}</b></td><td>${esc(TERMS[k].text)}${TERMS[k].act ? `<br/><span class="small muted">Что делать: ${esc(TERMS[k].act)}</span>` : ''}</td></tr>`).join('')}</tbody></table>
      </details>`;

    $app.querySelectorAll('[data-calc]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.calc);
        const it = items[idx];
        const card = $app.querySelector(`.ad-card[data-idx="${idx}"]`);
        const body = { advertId: it.campaign.advertId, nmId: it.nmId };
        card.querySelectorAll('[data-f]').forEach((inp) => {
          const v = String(inp.value).trim().replace(',', '.');
          if (v !== '') body[inp.dataset.f] = Number(v);
        });
        // Не меняли ставку — не масштабируем клики
        if (body.bid === it.inputs.bid) delete body.bid;
        if (body.dailyBudget === it.inputs.dailyBudget) delete body.dailyBudget;
        if (body.crPct === it.economics.cr) delete body.crPct;
        try {
          const r = await api('ads/calc', { method: 'POST', body });
          const e = r.economics;
          document.getElementById(`calcOut${idx}`).innerHTML = `
            <p><b>При ставке ${n(r.inputs.bid, 1)} ${bidUnit(it.campaign)}:</b> цена клика ${n(e.cpc, 2)} ₽, заказ с рекламы ${rub(e.costPerOrder)}, ДРР <b>${pct(e.drrPct)}</b>, прибыль с заказа после рекламы ${rub(e.profitPerOrderAfterAds)} (маржа ${pct(e.marginAfterAdsPct)}).</p>
            ${perDayLine(e.perDay, 'В день')}
            <p class="small muted">Клики в день: ${esc(r.inputs.clicksSource || '—')}.</p>
            ${scenarioTable(r.scenarios, it.campaign)}`;
        } catch (err) {
          toast(err.message);
        }
      }),
    );
    if (focus) $app.querySelector('.ad-card')?.scrollIntoView({ block: 'start' });
  }

  async function viewJournal() {
    setActiveTab('journal');
    const [j, ov] = await Promise.all([api('journal'), state.overview ? Promise.resolve(state.overview) : api('overview')]);
    state.overview = ov;
    const kinds = { note: 'Заметка', price: 'Цена', content: 'Контент', ads: 'Реклама', stock: 'Поставка', reviews: 'Отзывы', promo: 'Акция', strategy: 'Стратегия' };
    $app.innerHTML = `
      <h1>Журнал действий</h1>
      <p class="muted">Записывайте всё, что меняете: цену, фото, рекламу, поставки. Записи показываются отметками на графиках товара — так видно, что сработало.</p>
      <div class="panel"><form id="jForm">
        <div class="form-row">
          <label>Дата<br/><input type="date" id="jDate" value="${todayStr()}" /></label>
          <label>Товар<br/><select id="jNm"><option value="">Весь магазин</option>${ov.products.map((p) => `<option value="${p.nmId}">${esc(shortTitle(p.title, p.vendorCode))}</option>`).join('')}</select></label>
          <label>Тип<br/><select id="jKind">${Object.entries(kinds).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        </div>
        <div class="form-row"><input class="grow" id="jText" placeholder="Что сделали" required /><button class="btn" type="submit">Добавить</button></div>
      </form></div>
      <div class="panel">${
        j.entries.length
          ? `<table class="data"><thead><tr><th>Дата</th><th>Товар</th><th>Тип</th><th>Что сделали</th><th></th></tr></thead><tbody>${j.entries
              .map((e) => `<tr><td class="num">${esc(e.date)}</td><td class="small">${e.nm_id ? esc(shortTitle(e.product_title, '')) : '<span class="muted">весь магазин</span>'}</td><td><span class="tag grey">${esc(kinds[e.kind] || e.kind)}</span></td><td>${esc(e.text)}</td><td><button class="btn small danger" data-del="${e.id}">×</button></td></tr>`)
              .join('')}</tbody></table>`
          : '<p class="empty">Записей пока нет.</p>'
      }</div>`;
    document.getElementById('jForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('journal', { method: 'POST', body: { date: document.getElementById('jDate').value, nmId: document.getElementById('jNm').value || null, kind: document.getElementById('jKind').value, text: document.getElementById('jText').value } });
        viewJournal();
      } catch (err) {
        toast(err.message);
      }
    });
    $app.querySelectorAll('button[data-del]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Удалить запись?')) return;
        await api(`journal/${b.dataset.del}`, { method: 'DELETE' });
        viewJournal();
      }),
    );
  }

  // ---------- Настройки ----------
  async function viewSettings() {
    setActiveTab('settings');
    const d = await api('settings');
    const s = d.settings;
    const field = (key, label, unit, hint = '') => `<label class="param"><div class="row"><span>${label}</span><span class="muted">${unit}</span></div><input type="number" step="0.01" min="0" data-set="${key}" value="${s[key]}" />${hint ? `<div class="hint">${hint}</div>` : ''}</label>`;
    $app.innerHTML = `
      <h1>Настройки</h1>
      <div class="panel"><h2>Себестоимость товаров</h2>
        <p class="muted">Берётся автоматически из таблицы «Финансы V3», лист «Себестоимость», по артикулу продавца — при каждом обновлении данных. Менять её — в <a href="/management/costs/" target="_blank" rel="noopener">Менеджмент → Себестоимость</a>. Вручную здесь можно указать только товары, которых нет в таблице.</p>
        <table class="data"><thead><tr><th>Товар</th><th>Артикул продавца</th><th>Себестоимость, ₽</th><th>Источник</th></tr></thead><tbody>${d.products
          .map(
            (p) => `<tr><td>${esc(shortTitle(p.title, p.vendor_code))}<div class="small muted">${p.nm_id}</div></td><td class="small">${esc(p.vendor_code || '—')}</td>
            <td>${p.cost_source === 'sheet' ? `<b>${n(p.cost_per_unit, 2)} ₽</b>` : `<input type="number" min="0" step="0.01" data-cost="${p.nm_id}" value="${p.cost_per_unit ?? ''}" />`}</td>
            <td class="small">${p.cost_source === 'sheet' ? `<span class="tag green">таблица</span> <span class="muted">${p.cost_updated_at ? esc(new Date(p.cost_updated_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })) : ''}</span>` : p.cost_per_unit != null ? '<span class="tag grey">вручную</span>' : '<span class="down">нет в таблице</span>'}</td></tr>`,
          )
          .join('')}</tbody></table>
        ${d.products.some((p) => p.cost_source !== 'sheet') ? '<p><button class="btn" id="btnCosts" type="button">Сохранить себестоимость</button></p>' : ''}
      </div>
      <div class="grid two">
        <div class="panel"><h2>Налог</h2>
          <p class="small muted">Единственное в расходах, чего нет у WB: зависит от вашей системы налогообложения. Комиссия, логистика, хранение, объём упаковки и выкуп берутся только из WB.</p>
          <label class="param"><div class="row"><span>Налог, % от цены продажи</span><span class="muted">%</span></div>
            <input type="number" step="0.1" min="0" max="100" data-set="taxPct" value="${s.taxPct ?? ''}" placeholder="не задан" />
            <div class="hint">${s.taxPct == null ? '<b class="down">Не задан</b> — прибыль считается без налога, и это видно в расчёте.' : 'Пусто — «не задан».'}</div></label>
        </div>
        <div class="panel"><h2>Ваши цели и пороги тревог</h2>
          ${field('targetDrrPct', 'Цель по ДРР', '%', 'Выше — тревога «ДРР выше цели»')}
          ${field('targetProfitPerUnit', 'Желаемая прибыль с продажи после рекламы', '₽')}
          ${field('minStockDays', 'Минимальный запас', 'дней')}
          ${field('minRating', 'Минимальный рейтинг', '★')}
          ${field('costPerReviewPoint', 'Стоимость 1 балла за отзыв (для стратегии «Отзывы»)', '₽')}
        </div>
      </div>
      <p><button class="btn" id="btnSettings" type="button">Сохранить настройки</button></p>
      <div class="panel"><h2>Тарифы WB (обновляются раз в сутки)</h2>
        <p class="small muted">Официальные тарифы из API WB: «Тарифы для коробов» и «Комиссия по категориям» (те же, что в кабинете → «Тарифы»). Любое изменение по вашим складам и предметам записывается ниже и в «Журнал».${d.tariffs.nextBoxDate ? ` <b>WB объявил новые тарифы коробов с ${esc(String(d.tariffs.nextBoxDate).slice(0, 10))}.</b>` : ''}</p>
        <h3>Комиссия</h3>
        ${d.tariffs.commission.length ? `<table class="data compact"><thead><tr><th>Предмет</th><th class="num">FBW (склад WB)</th><th class="num">FBS (ваш склад)</th><th>Обновлено</th></tr></thead><tbody>${d.tariffs.commission.map((c) => `<tr><td>${esc(c.subject_name)}</td><td class="num">${pct(c.fbw_pct)}</td><td class="num">${pct(c.fbs_pct)}</td><td class="small muted">${esc(String(c.updated_at || '').slice(0, 10))}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Ещё не загружено (полный сбор раз в сутки).</p>'}
        <h3>Склады, где лежат ваши товары</h3>
        ${d.tariffs.warehouses.length ? `<table class="data compact"><thead><tr><th>Склад</th><th class="num">Ваш остаток</th><th class="num">Логистика: 1-й литр</th><th class="num">доп. литр</th><th class="num">Хранение в день: 1-й литр</th><th class="num">доп. литр</th><th class="num">Коэф. склада</th><th>Тариф на</th></tr></thead><tbody>${d.tariffs.warehouses.map((w) => `<tr><td>${esc(w.warehouse)}</td><td class="num">${n(w.qty)}</td><td class="num">${n(w.delivery_base, 2)} ₽</td><td class="num">${n(w.delivery_liter, 2)} ₽</td><td class="num">${n(w.storage_base, 3)} ₽</td><td class="num">${n(w.storage_liter, 3)} ₽</td><td class="num">${pct(w.delivery_coef, 0)} / ${pct(w.storage_coef, 0)}</td><td class="small muted">${esc(w.tariff_date || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Ещё не загружено (полный сбор раз в сутки).</p>'}
        <h3>Размеры упаковки (из карточек WB)</h3>
        <table class="data compact"><thead><tr><th>Товар</th><th class="num">Д × Ш × В, см</th><th class="num">Объём, л</th><th class="num">Вес, кг</th></tr></thead><tbody>${d.products.map((p) => `<tr><td>${esc(shortTitle(p.title, p.vendor_code))}</td><td class="num">${p.length_cm ? `${n(p.length_cm, 1)} × ${n(p.width_cm, 1)} × ${n(p.height_cm, 1)}` : '<span class="down">нет — нужна категория токена «Контент»</span>'}</td><td class="num">${p.length_cm ? n((p.length_cm * p.width_cm * p.height_cm) / 1000, 3) : '—'}</td><td class="num">${p.weight_kg != null ? n(p.weight_kg, 3) : '—'}</td></tr>`).join('')}</tbody></table>
        <h3>История изменений тарифов</h3>
        ${d.tariffs.changes.length ? `<table class="data compact"><thead><tr><th>Когда</th><th>Что</th><th class="num">Было</th><th class="num">Стало</th></tr></thead><tbody>${d.tariffs.changes.map((c) => `<tr><td class="small">${esc(new Date(c.changed_at).toLocaleString('ru-RU'))}</td><td>${esc(c.item)} — ${esc(c.field)}</td><td class="num">${n(c.old_value, 3)}</td><td class="num">${n(c.new_value, 3)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">Изменений пока не было (отслеживание началось с первой загрузки).</p>'}
      </div>
      <div class="panel"><h2>Сбор данных из WB</h2>
        <p>${d.mock ? '<span class="tag">тестовый режим</span> ' : ''}Токен WB: ${d.tokenSet ? '<span class="tag green">задан</span>' : '<span class="tag grey">не задан</span>'} · воронка, цены, остатки и реклама обновляются сами каждый час; тарифы, размеры упаковки, остатки по складам, отзывы и финотчёт — раз в сутки.</p>
        <p><button class="btn ghost" id="btnQuick" type="button" ${d.syncRunning ? 'disabled' : ''}>Быстрое обновление</button> <button class="btn ghost" id="btnFull" type="button" ${d.syncRunning ? 'disabled' : ''}>Полное обновление</button></p>
        ${
          d.runs.length
            ? `<table class="data"><thead><tr><th>Начало</th><th>Тип</th><th>Итог</th><th>Шаги</th></tr></thead><tbody>${d.runs
                .map(
                  (r) => `<tr><td class="small">${esc(new Date(r.started_at).toLocaleString('ru-RU'))}</td><td>${r.kind === 'full' ? 'полный' : 'быстрый'}</td><td>${statusTagRun(r.status)}</td>
                  <td class="small">${r.details.map((x) => `${x.ok ? '✓' : '✗'} ${esc(x.label)}${x.ok ? '' : `: <span class="down">${esc(x.error)}</span>`}`).join('<br/>')}</td></tr>`,
                )
                .join('')}</tbody></table>`
            : '<p class="empty">Сбор ещё не запускался.</p>'
        }
      </div>`;
    document.getElementById('btnCosts')?.addEventListener('click', async () => {
      try {
        for (const inp of $app.querySelectorAll('input[data-cost]')) {
          await api(`products/${inp.dataset.cost}`, { method: 'PUT', body: { cost_per_unit: inp.value } });
        }
        toast('Себестоимость сохранена');
      } catch (err) {
        toast(err.message);
      }
    });
    document.getElementById('btnSettings').addEventListener('click', async () => {
      try {
        const body = Object.fromEntries([...$app.querySelectorAll('input[data-set]')].map((i) => [i.dataset.set, i.value]));
        await api('settings', { method: 'PUT', body });
        toast('Настройки сохранены');
      } catch (err) {
        toast(err.message);
      }
    });
    const sync = (kind) => async () => {
      try {
        await api('sync', { method: 'POST', body: { kind } });
        toast(kind === 'full' ? 'Полный сбор запущен — это займёт 10–15 минут из-за лимитов WB.' : 'Сбор запущен — 2–5 минут.');
        refreshSyncStatus();
        setTimeout(viewSettings, 1500);
      } catch (err) {
        toast(err.message);
      }
    };
    document.getElementById('btnQuick').addEventListener('click', sync('quick'));
    document.getElementById('btnFull').addEventListener('click', sync('full'));
  }
  function statusTagRun(s) {
    const map = { ok: ['успешно', 'green'], partial: ['частично', ''], error: ['ошибка', 'grey'], running: ['идёт', ''] };
    const [t, c] = map[s] || [s, 'grey'];
    return `<span class="tag ${c}">${t}</span>`;
  }

  // ---------- Запуск ----------
  async function boot() {
    try {
      const token = takeTokenFromUrl();
      if (token) {
        try {
          await api('login', { method: 'POST', body: { token } });
        } catch (err) {
          return showLogin(err.message);
        }
      }
      const me = await api('me');
      if (!me.authenticated) return showLogin();
      document.getElementById('topbar').classList.remove('hidden');
      document.getElementById('mockBanner').classList.toggle('hidden', !me.mock);
      refreshSyncStatus();
      route();
    } catch (err) {
      $app.innerHTML = `<div class="panel">Не удалось загрузить: ${esc(err.message)}</div>`;
    }
  }
  boot();
})();
