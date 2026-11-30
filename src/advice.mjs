// «Что делать с товаром»: подсказки по реальной воронке за 14 дней и сравнение «до и после» для запущенных планов.
//
// Как устроено: для каждого товара смотрим, на каком шаге воронки он теряет покупателей,
// сравнивая со средним по всем отслеживаемым товарам магазина (свой магазин — честная мерка:
// товары похожие, а средних по категории в API WB нет). К каждой причине — 1–2 стратегии
// из библиотеки (src/strategies.mjs) и объяснение «почему». Никаких прогнозов здесь нет — только факт.
import { addDays, todayMsk } from './dates.mjs';
import { overview, periodMetrics, summaryPeriod } from './metrics.mjs';

const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const pctTxt = (v) => (v == null ? '—' : `${String(round(v, 1)).replace('.', ',')}%`);

export const ADVICE_DAYS = 14;
const MIN_OPENS = 50; // меньше переходов за 14 дней — конверсии ещё случайны
const WEAK = 0.8; // «заметно ниже среднего» — меньше 80% от среднего по магазину

/**
 * Подсказки по каждому отслеживаемому товару.
 * Возвращает { days, store: { cartConv, orderConv, opensPerProduct }, products: [{ nmId, title, metrics, problems: [...], ok }] }
 * problem: { level: 'critical' | 'warning' | 'info', step, title, why, strategies: [key], link? }
 */
export function productAdvice(db, settings, today = todayMsk()) {
  const period = summaryPeriod(db, String(ADVICE_DAYS), today);
  const items = overview(db, settings, today, period);
  const tot = items.reduce((a, p) => ({ open: a.open + p.week.open, cart: a.cart + p.week.cart, orders: a.orders + p.week.orders }), { open: 0, cart: 0, orders: 0 });
  const store = {
    cartConv: tot.open ? (tot.cart / tot.open) * 100 : null,
    orderConv: tot.cart ? (tot.orders / tot.cart) * 100 : null,
    opensPerProduct: items.length ? tot.open / items.length : null,
  };
  const activePlans = db.prepare("SELECT id, nm_id, strategy_key, title, start_date FROM plans WHERE status = 'active'").all();

  const products = items.map((p) => {
    const w = p.week;
    const u = p.unit;
    const snap = p.snapshot;
    const problems = [];
    const add = (level, step, title, why, strategies = [], link = null) => problems.push({ level, step, title, why, strategies, link });
    const enough = w.open >= MIN_OPENS;
    const rating = snap.feedback_rating ?? snap.product_rating;
    const liveAds = (p.campaigns || []).filter((c) => c.status === 9);

    // 1. Остаток: без товара на складе разгонять нечего
    if (snap.stocks_wb === 0) add('critical', 'stock', 'Нет остатка на складе WB', 'Карточка не продаётся, пока не приедет поставка. Любое продвижение сейчас — впустую.');
    else if (p.stockDays != null && p.stockDays < settings.minStockDays)
      add('warning', 'stock', `Остатка хватит на ~${p.stockDays} дн.`, `Это меньше вашего минимума (${settings.minStockDays} дн.). Сначала поставка — иначе разгон закончится пустой карточкой и просадкой в поиске.`);

    // 2. Экономика: продажа в минус — сначала цена/себестоимость, а не продвижение
    if (u.profitPerUnit != null && u.profitPerUnit < 0)
      add('critical', 'economy', 'Каждая продажа в минус', `Маржа ${round(u.profitPerUnit, 0)} ₽ на штуку ещё до рекламы. Продвигать такой товар — увеличивать убыток. Проверьте цену и себестоимость (безубыточная цена — ${u.breakEvenPrice != null ? `${Math.round(u.breakEvenPrice)} ₽` : '—'}).`);
    else if (u.profitPerUnit == null) add('info', 'economy', 'Прибыль не считается', `Не хватает данных: ${(u.missing || []).join(', ') || 'себестоимости'}. Советы по рекламе будут без чисел.`);

    // 3. Отзывы и рейтинг — то, что видит покупатель до заказа
    if (p.feedbacks?.negUnanswered > 0) add('critical', 'reviews', `Негативных отзывов без ответа: ${p.feedbacks.negUnanswered}`, 'Покупатели читают ответы продавца. Ответьте в кабинете WB — это бесплатно и сразу.');
    if (rating != null && rating > 0 && rating < settings.minRating)
      add('warning', 'reviews', `Рейтинг ${String(rating).replace('.', ',')} — ниже цели ${String(settings.minRating).replace('.', ',')}`, 'Низкий рейтинг снижает и переходы, и заказы. Новые хорошие отзывы его поднимут.', ['reviews']);

    // 4. Воронка — сравнение со средним по магазину
    if (enough && store.cartConv && w.cartConv != null && w.cartConv < store.cartConv * WEAK)
      add('warning', 'cart', `В корзину кладут реже, чем у других ваших товаров`, `${pctTxt(w.cartConv)} против ${pctTxt(store.cartConv)} в среднем. Покупатель открыл карточку и ушёл: чаще всего — фото, название, описание или цена.`, ['seo', 'discount']);
    if (enough && w.cart >= 10 && store.orderConv && w.orderConv != null && w.orderConv < store.orderConv * WEAK)
      add('warning', 'order', 'Из корзины заказывают реже, чем у других', `${pctTxt(w.orderConv)} против ${pctTxt(store.orderConv)} в среднем. Покупатель сравнивает с конкурентами в корзине: решают цена, отзывы и срок доставки.`, ['reviews', 'discount']);
    if (!enough) add('info', 'traffic', `Мало переходов: ${w.open} за ${ADVICE_DAYS} дней`, `Конверсии по такому числу ещё случайны. Главное сейчас — привести людей в карточку.`, u.profitPerUnit > 0 ? ['seo', 'ads_cpc'] : ['seo']);
    else if (store.opensPerProduct && items.length > 1 && w.open < store.opensPerProduct * 0.5)
      add('warning', 'traffic', 'Переходов меньше, чем у других ваших товаров', `${w.open} за ${ADVICE_DAYS} дней против ${Math.round(store.opensPerProduct)} в среднем. Карточку мало видят: поможет SEO, а при плюсовой марже — реклама.`, u.profitPerUnit > 0 ? ['seo', 'ads_cpc'] : ['seo']);

    // 5. Реклама уже идёт — её вывод на вкладке «Реклама»
    if (liveAds.length && w.ads.spend > 0 && w.ads.orders === 0)
      add('warning', 'ads', `Реклама потратила ${Math.round(w.ads.spend)} ₽ без заказов за ${ADVICE_DAYS} дней`, 'Проверьте ставку и карточку. Подробный разбор — на вкладке «Реклама».', [], `#/ads?c=${liveAds[0].advertId}`);

    const blocking = problems.some((x) => x.level === 'critical' || x.step === 'stock');
    // Всё в порядке и есть маржа — можно масштабировать
    if (!problems.some((x) => x.level !== 'info') && enough && u.profitPerUnit > 0 && !blocking)
      add('good', 'grow', 'Воронка в норме — можно разгонять', `Конверсии не хуже среднего по магазину, маржа ${Math.round(u.profitPerUnit)} ₽ с продажи. Следующий шаг — больше трафика.`, liveAds.length ? ['combo'] : ['ads_cpc', 'combo']);

    const order = { critical: 0, warning: 1, good: 2, info: 3 };
    problems.sort((a, b) => order[a.level] - order[b.level]);
    return {
      nmId: p.nmId,
      title: p.title,
      vendorCode: p.vendorCode,
      status: p.status,
      metrics: { open: w.open, cart: w.cart, orders: w.orders, cartConv: w.cartConv, orderConv: w.orderConv, buyouts: w.buyouts, stocks: snap.stocks_wb, stockDays: p.stockDays, rating, profitPerUnit: u.profitPerUnit },
      problems,
      activePlans: activePlans.filter((x) => x.nm_id === p.nmId).map((x) => ({ id: x.id, title: x.title, strategyKey: x.strategy_key, startDate: x.start_date })),
    };
  });
  return { days: ADVICE_DAYS, store: { cartConv: round(store.cartConv, 1), orderConv: round(store.orderConv, 1), opensPerProduct: round(store.opensPerProduct, 0) }, products };
}

/**
 * «До и после» для запущенного плана — только факт, в среднем за день.
 * До — 14 дней перед стартом, после — со дня старта (не больше 30 дней). Пока после старта меньше 3 дней — рано судить.
 */
export function planBeforeAfter(db, plan, today = todayMsk()) {
  if (!plan.start_date) return null;
  const start = plan.start_date;
  const afterTo = [today, plan.end_date, addDays(start, 29)].filter(Boolean).sort()[0];
  const before = periodMetrics(db, plan.nm_id, addDays(start, -ADVICE_DAYS), addDays(start, -1));
  const after = afterTo >= start ? periodMetrics(db, plan.nm_id, start, afterTo) : null;
  const perDay = (m) => (m && m.days ? { opens: round(m.open / m.days, 1), orders: round(m.orders / m.days, 2), cartConv: m.cartConv, orderConv: m.orderConv, adSpend: round(m.ads.spend / m.days, 0) } : null);
  const b = perDay(before);
  const a = perDay(after);
  const row = (key, label, unit, better = 'up') => {
    const bv = b?.[key] ?? null;
    const av = a?.[key] ?? null;
    const deltaPct = bv && av != null ? round(((av - bv) / bv) * 100, 0) : null;
    return { key, label, unit, before: bv, after: av, deltaPct, good: deltaPct == null ? null : better === 'up' ? deltaPct >= 0 : deltaPct <= 0 };
  };
  return {
    beforeDays: before.days,
    afterDays: after?.days ?? 0,
    tooEarly: !after || after.days < 3,
    rows: [row('opens', 'Переходы в день', ''), row('cartConv', 'Конверсия в корзину', '%'), row('orderConv', 'Конверсия в заказ', '%'), row('orders', 'Заказы в день', ''), row('adSpend', 'Реклама в день', '₽', 'down')],
  };
}
