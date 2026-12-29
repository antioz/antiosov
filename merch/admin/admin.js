(() => {
  const app = document.getElementById('app');
  const tokKey = 'merchAdminToken';
  let token = null; try { token = localStorage.getItem(tokKey); } catch (e) {}
  const A = (a, o = {}) => api(a, { ...o, token });
  const ST = { new: 'новый', paid: 'оплачен', packed: 'собран', shipped: 'отправлен', done: 'выполнен', returned: 'возврат', cancelled: 'отменён', expired: 'просрочен' };
  const NEXT = { paid: 'Собран', packed: 'Отправлен', shipped: 'Выполнен' };
  const d = s => new Date(s).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const badge = o => `<span class="badge ${o.status}">${ST[o.status] || o.status}</span>${o.is_preorder ? ' <span class="badge pre">предзаказ</span>' : ''}`;
  const dd = s => new Date(s).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const localDT = iso => { const d = new Date(iso), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
  const isDiploma = o => o.kind === 'diploma' || o.product_kind === 'diploma' || o.delivery_mode === 'diploma';
  const isDigital = o => !isDiploma(o) && (o.kind === 'digital' || o.delivery_mode === 'none');
  const isEvent = o => o.kind === 'event' || o.delivery_mode === 'event';
  const dlMark = o => isDigital(o) ? `<br><small class="meta">${o.downloaded_at ? 'скачан ' + dd(o.downloaded_at) : 'не скачан'}</small>` : '';
  // price_diff:N — заявка создана, просто Яндекс посчитал доставку иначе, чем при оплате; это не ошибка
  const ydNote = e => { if (!e) return ''; const m = /^price_diff:(-?\d+)$/.exec(e); return m ? `<br><small class="meta">Яндекс посчитал доставку на ${Math.abs(+m[1])} ₽ ${+m[1] > 0 ? 'дороже' : 'дешевле'}, чем заплатил покупатель</small>` : `<br><small style="color:#7a1c1c">${esc(e)}</small>`; };
  const item = o => `${esc(o.product_title)}${o.size && o.size !== '-' ? ' ' + esc(o.size) : ''} × ${o.qty}`;
  // Имена полей сервера → как поле называется в форме: ошибка должна называть то, что владелец видит на экране.
  const FL = { id: '«Slug» — адрес страницы: строчная латиница, цифры и дефис, 2–41 символа, например nova-futbolka', title: '«Название»', price: '«Цена, ₽» — целое число от 1', kind: '«Тип»', event_at: '«Дата и время начала»', age_mark: '«Возрастной знак»', file_key: '«Архив»', free_file_key: '«Бесплатная версия»', free_until: '«Бесплатно до»', product_id: '«Slug» товара', body_md: '«Текст» статьи', subtitle: '«Подпись»', text: '«Ответ»', status: 'фильтр статусов' };
  const fail = e => { if (e.code === 401) { token = null; try { localStorage.removeItem(tokKey); } catch (_) {} route(); } else { const x = e.data || {}; const m = { need_mark_codes: `Не хватает кодов маркировки (нужно ${x.need}, есть ${x.have}). Добавь коды в пул товара (Товары → карточка → «Пул кодов ЧЗ») или впиши в заказ вручную.`, closing_failed: 'Т-Банк не принял закрывающий чек: ' + (x.tb ? (x.tb.Message || '') + ' ' + (x.tb.Details || '') + ' (код ' + (x.tb.ErrorCode || '?') + ')' : (x.message || '')) + '. Статус не изменён.', closing_done: 'Закрывающий чек уже пробит — коды не меняются.', validation: x.field === 'mark_codes' ? (x.reason === 'duplicate' ? 'Один код вписан дважды.' : x.reason === 'too_many' ? `Кодов больше, чем штук в заказе (${x.need}).` : 'Это не код «Честного знака»: он начинается с 01, затем 14 цифр, затем 21… ' + (x.code || '')) : 'Проверь поле ' + (FL[x.field] || '«' + x.field + '»') }[x.error]; alert(m || 'Ошибка: ' + (x.error || e.message)); } };

  function login() {
    app.innerHTML = `<form id="lf" class="center" style="max-width:320px"><label class="field"><span>Пароль</span><input type="password" name="p" autofocus></label><button class="btn">Войти</button></form>`;
    app.querySelector('#lf').onsubmit = async e => { e.preventDefault(); try { const r = await api('admin/login', { method: 'POST', body: { password: e.target.p.value } }); token = r.token; try { localStorage.setItem(tokKey, token); } catch (_) {} location.hash = '#orders'; route(); } catch (err) { alert(err.message === 'too_many' ? 'Слишком много попыток, подожди 10 минут' : 'Неверный пароль'); } };
  }
  const tabs = cur => `<div class="tabs"><a href="#orders" class="${cur === 'orders' ? 'on' : ''}">Заказы</a><a href="#products" class="${cur === 'products' ? 'on' : ''}">Товары</a><a href="#articles" class="${cur === 'articles' || cur === 'article' ? 'on' : ''}">Статьи</a><a href="#book" class="${cur === 'book' ? 'on' : ''}">Книга</a><a href="#club" class="${cur === 'club' ? 'on' : ''}">Клуб</a><a href="#mail" class="${cur === 'mail' ? 'on' : ''}">Рассылка</a><a href="#clients" class="${cur === 'clients' ? 'on' : ''}">Клиенты</a><a href="#inbox" class="${cur === 'inbox' || cur === 'letter' ? 'on' : ''}">Письма</a><a href="#" id="logout">Выйти</a></div>`;
  const bindLogout = () => { const l = document.getElementById('logout'); if (l) l.onclick = e => { e.preventDefault(); token = null; try { localStorage.removeItem(tokKey); } catch (_) {} route(); }; };

  // Сводка по всем активным товарам и всем, у кого есть продажи. «—» — показатель к товару не относится.
  const UNIT = { event: 'билетов', book: 'экземпляров', diploma: 'участников', digital: 'покупок', physical: 'штук' };
  const statsTable = (st, prods = [], bookShip = {}) => {
    const blank = p => ({ kind: p.kind || 'physical', title: p.title, free_downloads: 0, paid_orders: 0, paid_qty: 0, paid_downloads: 0, to_ship: 0 });
    const all = { ...Object.fromEntries(prods.filter(p => p.active).map(p => [p.id, blank(p)])), ...st };
    Object.entries(bookShip).forEach(([id, n]) => { if (all[id]) all[id] = { ...all[id], to_ship: n }; });
    const rows = Object.entries(all);
    if (!rows.length) return '';
    const c = (v, show) => show ? `<b>${v}</b>` : '<span class="meta">—</span>';
    return `<table style="margin:0 0 28px"><tr><th>Товар</th><th>Оплачено заказов</th><th>Штук</th><th>К отправке</th><th>Бесплатно скачали</th><th>Скачиваний по оплате</th></tr>
      ${rows.map(([, v]) => `<tr><td>${esc(v.title)}</td><td>${c(v.paid_orders, true)}</td><td>${c(v.paid_qty, true)} <span class="meta">${UNIT[v.kind] || ''}</span></td><td>${c(v.to_ship, v.kind === 'physical' || v.kind === 'book')}${v.kind === 'book' && v.to_ship ? ' <span class="meta">предзаказ</span>' : ''}</td><td>${c(v.free_downloads, v.kind === 'digital')}</td><td>${c(v.paid_downloads, v.kind === 'digital')}</td></tr>`).join('')}</table>`; };

  let OF = ''; // фильтр заказов по товару; '' — все
  async function orders(status) {
    // Прогрессивная загрузка (практика для тяжёлых дашбордов): каркас вкладки рисуется сразу, список заказов —
    // первым лёгким запросом; статистика, товары и предзаказы книги догружаются фоном и подставляются
    // в плейсхолдеры. Раньше всё ждало один жирный dashboard (~16–18 с на холодном инстансе).
    const inboxP = A('admin/inbox').then(r => r, e => ({ error: e })); // письма грузятся параллельно и не мешают заказам
    let prods = [];
    const filters = ['', 'paid', 'packed', 'shipped', 'done', 'returned', 'new', 'cancelled', 'expired'];
    app.innerHTML = tabs('orders') + `<div class="summary"><span id="inboxLine" class="meta">письма…</span><span id="ydWarn" class="meta">статистика…</span></div>
      <div id="statsBox" class="meta" style="padding:8px 0">статистика грузится…</div>
      <div class="tabs">${filters.map(f => `<a href="#orders${f ? '/' + f : ''}" class="${(status || '') === f ? 'on' : ''}">${f ? ST[f] : 'все'}</a>`).join('')}</div>
      <div style="text-align:center;margin:0 0 16px"><select id="oProd" disabled style="height:40px;border:1px solid var(--line);font:inherit;font-size:14px;padding:0 8px;background:#fff">
        <option value="">товары…</option></select></div>
      <table id="oTbl"><tr><td colspan="6" class="meta" style="text-align:center">заказы грузятся…</td></tr></table>`;
    bindLogout();
    // Фоновый пинг: греет инстанс и запускает обслуживание БД по таймеру (ping в merch-api/index.js) — ничего не блокирует.
    A('ping').catch(() => {});
    let orders;
    try { orders = (await A('admin/orders', { q: { status } })).orders; }
    catch (e) { const t = app.querySelector('#oTbl'); if (t) t.innerHTML = '<tr><td colspan="6" class="meta" style="text-align:center">заказы не загрузились</td></tr>'; return fail(e); }
    const kindOf = id => { const p = prods.find(x => x.id === id); return p ? p.kind : ''; };
    // «все» — без неоплаченных (new — ждёт оплату, expired — не оплатили за 20 мин): их видно в своих фильтрах.
    // Фильтр по товару — по уже загруженным заказам, без повторного запроса (холодный старт функции — до 20 с).
    const drawOrders = () => {
      const t = app.querySelector('#oTbl');
      t.innerHTML = `<tr><th>№</th><th>Дата</th><th>Что</th><th>Кто</th><th>Сумма</th><th>Статус</th></tr>
      ${orders.filter(o => (OF === '__merch' ? kindOf(o.product_id) === 'physical' : !OF || o.product_id === OF) && (status || !['new', 'expired'].includes(o.status))).map(o => `<tr class="row" data-id="${o.id}"><td>${o.id}</td><td>${d(o.created_at)}</td><td>${item(o)}${dlMark(o)}</td><td>${esc(o.customer_name || (isDigital(o) || isEvent(o) || isDiploma(o) ? o.customer_email : ''))}</td><td>${rub(o.total)}</td><td class="st">${badge(o)}${NEXT[o.status] && !(isDigital(o) || isEvent(o) || isDiploma(o)) ? ` <button class="btn ghost st-next" data-id="${o.id}">→ ${NEXT[o.status]}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="meta">пусто</td></tr>'}`;
      t.querySelectorAll('tr.row').forEach(r => r.onclick = () => location.hash = '#order/' + r.dataset.id);
      // Смена статуса прямо из списка — тот же шаг вперёд, что и кнопка в карточке заказа (сервер другие переходы не принимает).
      t.querySelectorAll('.st-next').forEach(b => b.onclick = async e => {
        e.stopPropagation(); const o = orders.find(x => x.id === b.dataset.id); if (!o) return;
        if (!confirm(`${o.id}: ${ST[o.status]} → ${NEXT[o.status].toLowerCase()}?${o.status === 'packed' ? '\nПокупателю уйдёт письмо об отправке.' : ''}`)) return;
        b.disabled = true;
        try { const r = await A('admin/order', { method: 'POST', body: { id: o.id, action: 'next' } }); o.status = (r.order && r.order.status) || o.status; drawOrders(); }
        catch (err) { b.disabled = false; if ((err.data || {}).error === 'need_mark_codes') { alert('Нужны коды «Честного знака» — открываю заказ.'); location.hash = '#order/' + o.id; } else fail(err); }
      });
    };
    drawOrders();
    app.querySelector('#oProd').onchange = e => { OF = e.target.value; drawOrders(); };
    // Фон: сводка + товары + предзаказы книги. Подставляются по готовности, без блокировки таблицы.
    (async () => {
      let s, bookOrders;
      try { const [s2, p2, b2] = await Promise.all([A('admin/summary'), A('admin/products'), A('admin/book_orders')]);
        s = s2; prods = p2.products; bookOrders = b2.orders; }
      catch (e) { if (e.code === 401) throw e; const el = document.getElementById('statsBox'); if (el) el.textContent = 'статистика: не загрузилась'; return; }
      const bookShip = {}; (bookOrders || []).filter(o => ['paid', 'packed'].includes(o.status)).forEach(o => { bookShip[o.product_id] = (bookShip[o.product_id] || 0) + (o.qty || 1); });
      if (!document.getElementById('statsBox')) return; // ушёл со вкладки, не дорисовываем
      document.getElementById('ydWarn').outerHTML = `${s.yd_mode !== 'prod' ? `<span style="color:#7a1c1c">⚠ Яндекс Доставка не в боевом режиме (${esc(s.yd_mode)})</span>` : ''}${s.yd_env_mismatch ? `<span style="color:#7a1c1c">⚠ ${s.yd_env_mismatch} заказ(ов) создано в другом режиме Яндекс Доставки</span>` : ''}`;
      const box = document.getElementById('statsBox'); box.className = ''; box.innerHTML = statsTable(s.stats || {}, prods, bookShip);
      const sel = app.querySelector('#oProd');
      sel.innerHTML = `<option value="">все товары</option><option value="__merch" ${OF === '__merch' ? 'selected' : ''}>Мерч (все вещи)</option>${Object.entries(s.stats || {}).map(([id, v]) => `<option value="${esc(id)}" ${OF === id ? 'selected' : ''}>${esc(v.title)}</option>`).join('')}`;
      sel.disabled = false;
    })();
    inboxP.then(r => { const el = document.getElementById('inboxLine'); if (!el) return;
      if (r.error || typeof r.unread !== 'number') { el.className = 'meta'; el.textContent = 'письма: нет связи с почтой'; return; }
      el.className = ''; el.innerHTML = `<a href="#inbox" style="color:inherit">Новых писем от клиентов: ${r.unread > 0 ? `<b>${r.unread}</b>` : r.unread}</a>`; });
  }

  // Чек при отправке: первый чек был «предоплата 100%» → при переходе в «отправлен» сервер пробивает закрывающий (полный расчёт).
  // Маркированный товар — с кодом «Честного знака» на каждую штуку; без кодов статус не сменится.
  const closingBlock = o => {
    const marked = o.product && o.product.marked, codes = (() => { try { return JSON.parse(o.mark_codes || '[]'); } catch (_) { return []; } })();
    const head = o.closing_receipt_at ? `пробит ${d(o.closing_receipt_at)}` : `не пробит — пробьётся сам при переходе в «отправлен»${marked ? ', когда вписаны коды' : ''}`;
    return `<div style="margin:24px 0;padding:16px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)">
      <div class="kv"><b>Закрывающий чек</b><span>${head}${o.closing_error ? `<br><small style="color:#7a1c1c">${esc(o.closing_error)}</small>` : ''}</span>
      ${marked && o.closing_receipt_at ? `<b>Коды ЧЗ</b><span style="font-family:monospace;font-size:13px">${codes.map(esc).join('<br>')}</span>` : ''}</div>
      ${marked && !o.closing_receipt_at ? `<label class="field" style="margin:12px 0 8px"><span>Коды «Честного знака» — по одному на строку, по коду на каждую штуку (<b id="mcCount"></b>). Сканер DataMatrix или вручную строка под квадратом: 01…21…</span><textarea id="markCodes" rows="${Math.max(3, o.qty + 1)}" style="font-family:monospace;font-size:13px">${esc(codes.join('\n'))}</textarea></label><button class="btn ghost" id="saveCodes" style="width:auto;padding:0 20px">Сохранить коды</button>` : ''}
      ${!o.closing_receipt_at && ['shipped', 'done'].includes(o.status) ? ` <button class="btn ghost" data-act="close_receipt" style="width:auto;padding:0 20px;margin-top:8px">Пробить закрывающий чек</button>` : ''}</div>`;
  };
  async function order(id) {
    const { order: o } = await A('admin/order', { q: { id } });
    const ev = isEvent(o), dip = isDiploma(o), dig = isDigital(o) && !ev, noShip = dig || ev || dip;
    app.innerHTML = tabs('orders') + `<p class="meta"><a href="#orders" style="color:inherit;text-decoration:none">← заказы</a></p><h2>${o.id} ${badge(o)}</h2>
      <div class="kv"><b>Создан</b><span>${d(o.created_at)}</span><b>Товар</b><span>${item(o)} — ${rub(o.price_item)} × ${o.qty}</span>${dip ? `<b>Тип</b><span>практикум (диплом)</span><b>Имя в дипломе</b><span>${esc(o.customer_name)}</span>` : ev ? `<b>Тип</b><span>мероприятие</span><b>Билетов</b><span>${o.qty}</span>` : dig ? `<b>Тип</b><span>цифровой</span><b>Скачивание</b><span>${o.downloaded_at ? `скачан ${d(o.downloaded_at)}${o.download_count ? ' · раз: ' + o.download_count : ''}` : 'не скачан'}</span>` : `<b>Доставка</b><span>${rub(o.price_delivery)} (${o.delivery_mode}${o.delivery_days ? ', ~' + o.delivery_days + ' дн.' : ''})</span>`}<b>Итого</b><span>${rub(o.total)}</span>
      <b>Покупатель</b><span>${noShip ? '' : `${esc(o.customer_name)}<br><a href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a> · `}<a href="mailto:${esc(o.customer_email)}">${esc(o.customer_email)}</a></span>
      ${o.inscription ? `<b>На форзаце</b><span>${esc(o.inscription).replace(/\n/g, '<br>')}</span>` : ''}
      ${noShip ? '' : `<b>Куда</b><span>${esc(o.pvz_address || o.address_text)}</span>
      <b>Яндекс</b><span>${o.yd_request_id ? `заявка ${esc(o.yd_request_id)} ${o.yd_track_url ? `· <a href="${esc(o.yd_track_url)}" target="_blank">трек</a>` : ''}` : (o.delivery_mode === 'yandex' ? '<span class="badge">заявка не создана</span>' : 'вручную')}${ydNote(o.yd_error)}</span>`}
      <b>Платёж</b><span>${esc(o.tb_payment_id || '—')}${o.tb_refund_id ? ' · возврат ' + esc(o.tb_refund_id) : ''}${o.mail_error ? `<br><small style="color:#7a1c1c">почта: ${esc(o.mail_error)}</small>` : ''}</span></div>
      <div class="row-actions">${NEXT[o.status] && !noShip ? `<button class="btn" data-act="next">→ ${NEXT[o.status]}</button>` : ''}
        ${['new', 'paid', 'packed'].includes(o.status) ? `<button class="btn ghost" data-act="cancel">Отменить${o.status !== 'new' ? ' и вернуть деньги' : ''}</button>` : ''}
        ${o.delivery_mode === 'yandex' && !o.yd_request_id && ['paid', 'packed'].includes(o.status) ? `<button class="btn ghost" data-act="retry_yd">Создать заявку Яндекс</button>` : ''}</div>
      ${o.needs_closing ? closingBlock(o) : ''}
      <label class="field"><span>Заметка (при статусе «отправлен» без заявки Яндекса уходит покупателю как трек)</span><textarea id="note">${esc(o.admin_note)}</textarea></label><button class="btn ghost" id="saveNote" style="width:auto;padding:0 20px">Сохранить заметку</button>`;
    app.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      if (b.dataset.act === 'cancel' && dig && o.status !== 'new' && o.downloaded_at && !confirm('Архив уже скачан — по оферте возврат не положен. Всё равно вернуть деньги?')) return;
      if (b.dataset.act === 'cancel' && !confirm(o.status === 'new' ? 'Отменить заказ?' : ev ? `Отменить и вернуть ${rub(o.total)}? Места вернутся в продажу.` : `Отменить и вернуть ${rub(o.total)} покупателю?`)) return;
      b.disabled = true; try { await A('admin/order', { method: 'POST', body: { id, action: b.dataset.act } }); order(id); } catch (e) { fail(e); b.disabled = false; } });
    const mc = app.querySelector('#markCodes');
    if (mc) {
      const cnt = () => { const n = mc.value.split(/\r?\n/).filter(s => s.trim()).length; app.querySelector('#mcCount').textContent = `${n} из ${o.qty}`; };
      mc.oninput = cnt; cnt();
      // Сканер DataMatrix печатает код и Enter — каждый код ложится своей строкой.
      app.querySelector('#saveCodes').onclick = async () => { try { await A('admin/order', { method: 'POST', body: { id, action: 'mark_codes', mark_codes: mc.value } }); order(id); } catch (e) { fail(e); } };
    }
    app.querySelector('#saveNote').onclick = async () => { try { await A('admin/order', { method: 'POST', body: { id, action: 'note', note: app.querySelector('#note').value } }); order(id); } catch (e) { fail(e); } };
    bindLogout();
  }

  // Предзаказы книги: все оплаченные и дальше (отменённые — серым), адрес по частям под Яндекс Доставку, надпись на форзаце.
  // CSV — к отправке (оплачен/собран), столбцы по полям API Яндекса (шаблон массовой загрузки виден только в кабинете — сверить при первой отправке).
  // JSON — полная копия всего списка. Резервная копия каждого оплаченного заказа лежит ещё и в бакете: preorders/<номер>.json.
  async function book() {
    const { orders: os } = await A('admin/book_orders');
    const live = os.filter(o => o.status !== 'cancelled'), toShip = os.filter(o => ['paid', 'packed'].includes(o.status));
    const pref = o => o.pvz_id ? 'ПВЗ выбран' : o.addr.pref === 'pvz' ? 'ПВЗ рядом' : 'до двери';
    const fio = o => [o.addr.last_name, o.addr.first_name, o.addr.middle_name].filter(Boolean).join(' ') || o.name;
    app.innerHTML = tabs('book') + `<div class="summary"><span>Заказов: <b>${live.length}</b></span><span>Экземпляров: <b>${live.reduce((a, o) => a + o.qty, 0)}</b></span><span>К отправке: <b>${toShip.length}</b></span><span>С пожеланием: <b>${live.filter(o => o.inscription).length}</b></span><a href="#product/${esc((os[0] && os[0].product_id) || 'vtoraya')}" style="color:inherit">настройки книги (цена, фото, письмо)</a></div>
      <p style="text-align:center"><button class="btn" id="csv" style="width:auto;padding:0 22px">CSV для Яндекс Доставки</button> <button class="btn ghost" id="js" style="width:auto;padding:0 22px">Всё в JSON</button></p>
      <table><tr><th>Заказ</th><th>Кому</th><th>Куда</th><th>На форзаце</th></tr>
      ${os.map(o => `<tr class="row" data-id="${o.id}" style="${o.status === 'cancelled' ? 'opacity:.45' : ''}"><td>${o.id}<br>${badge(o)}<br><small class="meta">${d(o.created_at)} · ${o.qty} шт · ${rub(o.total)}</small></td>
        <td>${esc(fio(o))}<br><small>${esc(o.phone)}<br>${esc(o.email)}</small></td><td><small class="meta">${pref(o)}</small><br>${esc(o.address_text)}</td><td>${esc(o.inscription).replace(/\n/g, '<br>') || '<span class="meta">—</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="meta">пока пусто</td></tr>'}</table>`;
    app.querySelectorAll('tr.row').forEach(r => r.onclick = () => location.hash = '#order/' + r.dataset.id);
    const save = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
    const stamp = new Date().toISOString().slice(0, 10);
    app.querySelector('#csv').onclick = () => {
      const cell = v => { const t = String(v == null ? '' : v); return /[";\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      const head = ['Номер заказа', 'Статус', 'Дата', 'Экземпляров', 'Фамилия', 'Имя', 'Отчество', 'Телефон', 'E-mail', 'Способ получения', 'Адрес (город, улица, дом) или ПВЗ', 'ID пункта выдачи', 'Квартира', 'Индекс', 'Подъезд, этаж, домофон', 'Надпись на форзаце', 'Оплачено, ₽', 'Заявка Яндекса'];
      const rows = toShip.map(o => [o.id, ST[o.status], dd(o.created_at), o.qty, o.addr.last_name || o.name, o.addr.first_name || '', o.addr.middle_name || '', o.addr.phone_yd || String(o.phone).replace(/^\+/, ''), o.email,
        pref(o), o.pvz_address || o.addr.full_address || o.address_text, o.pvz_id, o.addr.flat || '', o.addr.zip || '', o.addr.comment || '', o.inscription, o.total, o.yd_request_id]);
      save(`kniga-predzakazy-${stamp}.csv`, '﻿' + [head, ...rows].map(r => r.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8'); };
    app.querySelector('#js').onclick = () => save(`kniga-predzakazy-${stamp}.json`, JSON.stringify(os, null, 2), 'application/json');
    bindLogout();
  }

  // Рассылка: подписчики (согласие отдельной галочкой в заказе), письмо себе на пробу, отправка всем порциями по 25
  // (функция живёт 30 с — сервер шлёт порцию и отдаёт next_offset, админка зовёт снова, пока не done).
  async function mail() {
    const [{ count, subscribers: subs, by_product: bp = {} }, { mailings }, { products: prods }] = await Promise.all([A('admin/subscribers'), A('admin/mailings'), A('admin/products')]);
    const ptitle = Object.fromEntries(prods.map(p => [p.id, p.title])); let aud = ''; const audN = () => aud ? (bp[aud] || 0) : count;
    app.innerHTML = tabs('mail') + `<div class="summary"><a href="#" id="subsT" style="color:inherit">Подписчиков: <b>${count}</b></a></div>
      <div id="subs" style="display:none;margin:0 0 28px"><table><tr><th>E-mail</th><th>Согласие</th><th>Источник</th></tr>
      ${subs.map(x => `<tr><td>${esc(x.email)}</td><td>${d(x.consent_at)}</td><td>${x.source ? (/^M-/.test(x.source) ? `<a href="#order/${esc(x.source)}" style="color:inherit">${esc(x.source)}</a>` : esc(x.source)) : ''}</td></tr>`).join('') || '<tr><td colspan="3" class="meta">пока никого</td></tr>'}</table></div>
      <form id="mf" style="max-width:640px;margin:0 auto"><label class="field"><span>Кому</span><select id="mAud" style="height:44px;border:1px solid var(--line);font:inherit;font-size:14px;padding:0 8px;background:#fff">
        <option value="">все подписчики (${count})</option>${prods.filter(p => bp[p.id]).map(p => `<option value="${esc(p.id)}">купили «${esc(p.title)}» (${bp[p.id]})</option>`).join('')}</select>
        <small class="meta">только подписчики; купившие — с оплаченным заказом товара</small></label>
      <label class="field"><span>Тема</span><input name="subject" maxlength="200"></label>
      <label class="field"><span>Текст (как есть; ссылки станут кликабельными, подвал с отпиской добавится сам)</span><textarea name="body" maxlength="20000" style="min-height:240px"></textarea></label>
      <div class="row-actions"><button type="button" class="btn ghost" id="mTest">Отправить себе</button><button type="button" class="btn" id="mAll" ${count ? '' : 'disabled'}>Отправить (${count})</button></div>
      <p class="meta" id="mSt"></p></form>
      <h2 style="margin-top:36px;text-align:center">Журнал</h2>
      <table><tr><th>Дата</th><th>Тема</th><th>Кому</th><th>Ушло</th><th>Ошибок</th></tr>
      ${mailings.map(m => `<tr><td>${d(m.created_at)}</td><td>${esc(m.subject)}</td><td>${m.audience ? 'купили «' + esc(ptitle[m.audience] || m.audience) + '»' : 'все подписчики'}</td><td>${m.sent}</td><td>${m.failed}</td></tr>`).join('') || '<tr><td colspan="5" class="meta">рассылок ещё не было</td></tr>'}</table>`;
    app.querySelector('#subsT').onclick = e => { e.preventDefault(); const b = app.querySelector('#subs'); b.style.display = b.style.display === 'none' ? '' : 'none'; };
    const form = app.querySelector('#mf'), st = app.querySelector('#mSt'), btns = [app.querySelector('#mTest'), app.querySelector('#mAll')];
    const val = () => { const subject = form.elements.namedItem('subject').value.trim(), body = form.elements.namedItem('body').value; if (!subject || !body.trim()) { alert('Нужны тема и текст'); return null; } return { subject, body }; };
    const lock = on => btns.forEach(b => { b.disabled = on || (b.id === 'mAll' && !audN()); });
    app.querySelector('#mAud').onchange = e => { aud = e.target.value; const b = app.querySelector('#mAll'); b.textContent = `Отправить (${audN()})`; lock(false); };
    const err = e => { if (e.code === 401) return fail(e); st.textContent = 'Ошибка: ' + (e.message === 'no_mailing' ? 'рассылка не найдена на сервере' : e.data && (e.data.field ? 'поле ' + e.data.field : e.data.error) || e.message); };
    app.querySelector('#mTest').onclick = async () => { const m = val(); if (!m) return; lock(true); st.textContent = 'отправляю себе…';
      try { const r = await A('admin/mailing', { method: 'POST', body: { ...m, test: true } }); st.textContent = r.sent ? 'пробное письмо ушло на адрес владельца' : 'не ушло — ошибка отправки'; } catch (e) { err(e); } lock(false); };
    app.querySelector('#mAll').onclick = async () => { const m = val(); if (!m || !confirm(`Отправить ${audN()} подписчикам${aud ? ', купившим «' + (ptitle[aud] || aud) + '»' : ''}?`)) return; lock(true);
      let mailing_id, offset = 0, sent = 0, failed = 0, total = audN(); const product_id = aud;
      try {
        for (;;) {
          st.textContent = `ушло ${sent} из ${total}, ошибок ${failed}…`;
          const r = await A('admin/mailing', { method: 'POST', body: { ...m, offset, product_id, ...(mailing_id ? { mailing_id } : {}) } });
          mailing_id = r.mailing_id; sent += r.sent; failed += r.failed; total = r.total;
          if (r.done) break;
          if (!(r.next_offset > offset)) throw Object.assign(new Error('stuck'), { data: { error: 'сервер не продвинулся (next_offset ' + r.next_offset + ')' } }); // защита от зацикливания
          offset = r.next_offset;
        }
        st.textContent = `готово: ушло ${sent} из ${total}, ошибок ${failed}`; alert(st.textContent); mail(); return;
      } catch (e) { err(e); st.textContent += ` (остановлено: ушло ${sent} из ${total}, ошибок ${failed})`; }
      lock(false); };
    bindLogout();
  }

  // Клиенты: представление над заказами (ключ — e-mail), без своей таблицы. Фильтры работают локально, без перезапроса.
  const CL = { onlyMail: false, q: '', sort: 'last', open: new Set() };
  async function clients() {
    const { clients: all } = await A('admin/clients');
    const canMail = all.filter(c => c.subscribed).length;
    app.innerHTML = tabs('clients') + `<div class="summary"><span>Клиентов: <b>${all.length}</b>, можно писать: <b>${canMail}</b></span></div>
      <div style="display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:center;margin:0 0 20px">
        <label class="check" style="margin:0"><input type="checkbox" id="cOnly" ${CL.onlyMail ? 'checked' : ''}> <span>только кому можно писать</span></label>
        <label class="field" style="margin:0;min-width:260px"><input id="cQ" placeholder="поиск: e-mail или телефон" value="${esc(CL.q)}"></label>
        <label class="field" style="margin:0"><select id="cSort" style="height:44px;border:1px solid var(--line);font:inherit;font-size:14px;padding:0 8px;background:#fff"><option value="last" ${CL.sort === 'last' ? 'selected' : ''}>по дате последнего заказа</option><option value="sum" ${CL.sort === 'sum' ? 'selected' : ''}>по сумме</option></select></label>
      </div><div id="cList"></div>`;
    const digits = s => String(s || '').replace(/\D/g, '');
    const paint = () => {
      const q = CL.q.trim().toLowerCase(), qd = digits(q);
      let list = all.filter(c => (!CL.onlyMail || c.subscribed) && (!q || c.email.toLowerCase().includes(q) || (qd.length >= 3 && (c.phones || []).some(p => digits(p).includes(qd)))));
      list = list.slice().sort(CL.sort === 'sum' ? (a, b) => b.sum_paid - a.sum_paid || Date.parse(b.last_at) - Date.parse(a.last_at) : (a, b) => Date.parse(b.last_at) - Date.parse(a.last_at));
      app.querySelector('#cList').innerHTML = `<table><tr><th>E-mail</th><th>Телефон</th><th>Заказов · оплачено</th><th>Сумма оплаченных</th><th>Последний заказ</th><th title="можно писать">✉</th></tr>
        ${list.map(c => `<tr class="row" data-e="${esc(c.email)}"><td>${esc(c.email)}${(c.names || []).length ? `<br><small class="meta">${esc(c.names.join(', '))}</small>` : ''}</td><td>${(c.phones || []).map(esc).join('<br>') || '<span class="meta">—</span>'}</td><td>${c.orders_total} · ${c.orders_paid}</td><td>${rub(c.sum_paid)}</td><td>${dd(c.last_at)}</td><td>${c.subscribed ? `<span title="согласие ${c.subscribed_at ? dd(c.subscribed_at) : ''}">✉</span>` : ''}</td></tr>
          ${CL.open.has(c.email) ? `<tr><td colspan="6" style="background:#fafafa;padding:4px 8px 12px"><table>${(c.orders || []).map(o => `<tr class="row" data-o="${esc(o.id)}"><td>${esc(o.id)}</td><td>${d(o.created_at)}</td><td>${esc(o.product_title || o.product_id)}</td><td>${badge(o)}</td><td>${rub(o.total)}</td></tr>`).join('')}</table></td></tr>` : ''}`).join('') || '<tr><td colspan="6" class="meta">никого не нашлось</td></tr>'}</table>`;
      app.querySelectorAll('#cList tr[data-e]').forEach(r => r.onclick = () => { const e = r.dataset.e; CL.open.has(e) ? CL.open.delete(e) : CL.open.add(e); paint(); });
      app.querySelectorAll('#cList tr[data-o]').forEach(r => r.onclick = ev => { ev.stopPropagation(); location.hash = '#order/' + r.dataset.o; });
    };
    app.querySelector('#cOnly').onchange = e => { CL.onlyMail = e.target.checked; paint(); };
    app.querySelector('#cQ').oninput = e => { CL.q = e.target.value; paint(); };
    app.querySelector('#cSort').onchange = e => { CL.sort = e.target.value; paint(); };
    paint(); bindLogout();
  }

  // Письма от клиентов: ящик REPLY_TO по IMAP (сервер отбирает письма покупателей/подписчиков и ответы на наши).
  const clientLine = c => c ? `клиент: ${c.orders_total} ${c.orders_total % 10 === 1 && c.orders_total % 100 !== 11 ? 'заказ' : [2, 3, 4].includes(c.orders_total % 10) && ![12, 13, 14].includes(c.orders_total % 100) ? 'заказа' : 'заказов'} · ${rub(c.sum_paid)}` : '';
  const fromHtml = l => `${l.from_name ? esc(l.from_name) + ' ' : ''}<span class="meta" style="letter-spacing:0;text-transform:none">&lt;${esc(l.from)}&gt;</span>`;
  async function inbox() {
    let r;
    try { r = await A('admin/inbox'); }
    catch (e) { if (e.code === 401) throw e; app.innerHTML = tabs('inbox') + `<p class="meta" style="text-align:center">письма: нет связи с почтой${e.message ? ' (' + esc(e.message) + ')' : ''}</p>`; bindLogout(); return; }
    const ls = r.letters || [];
    app.innerHTML = tabs('inbox') + `<div class="summary"><span>Новых: <b>${r.unread}</b></span><span>Всего за 90 дней: <b>${ls.length}</b></span></div>
      <table><tr><th>Дата</th><th>От кого</th><th>Тема</th></tr>
      ${ls.map(l => `<tr class="row" data-uid="${esc(l.uid)}" style="${l.unread ? 'font-weight:600' : ''}"><td>${d(l.date)}</td><td>${fromHtml(l)}${l.client ? `<br><small class="meta">${clientLine(l.client)}</small>` : ''}</td>
        <td>${esc(l.subject || '(без темы)')}<br><small style="font-weight:400;color:var(--dim)">${esc(l.snippet)}</small></td></tr>`).join('') || '<tr><td colspan="3" class="meta">писем нет</td></tr>'}</table>`;
    app.querySelectorAll('tr.row').forEach(t => t.onclick = () => location.hash = '#letter/' + t.dataset.uid); bindLogout();
  }

  async function letter(uid) {
    const l = await A('admin/letter', { q: { uid } }), c = l.client;
    app.innerHTML = tabs('letter') + `<p class="meta"><a href="#inbox" style="color:inherit;text-decoration:none">← ко всем письмам</a></p>
      <h2>${esc(l.subject || '(без темы)')}</h2>
      <div class="kv"><b>От кого</b><span>${fromHtml(l)}</span><b>Дата</b><span>${d(l.date)}</span>${(l.attachments || []).length ? `<b>Вложения</b><span>${l.attachments.map(a => esc(a.filename || a.name || a)).join(', ')} <small class="meta">(не показываются)</small></span>` : ''}</div>
      <div style="white-space:pre-wrap;word-break:break-word;font-size:15px;line-height:1.55;border-left:2px solid var(--line);padding:4px 0 4px 16px;margin:0 0 28px">${esc(l.text)}</div>
      ${c ? `<div style="background:#fafafa;padding:14px 16px;margin:0 0 28px"><div class="meta" style="margin-bottom:8px">Клиент</div>
        <div style="font-size:14px;margin-bottom:8px">${esc(c.email)}${(c.names || []).length ? ' · ' + esc(c.names.join(', ')) : ''}${(c.phones || []).length ? ' · ' + c.phones.map(esc).join(', ') : ''}<br>заказов ${c.orders_total} · оплачено ${c.orders_paid} · ${rub(c.sum_paid)}${c.subscribed ? ' · ✉ можно писать' : ''}</div>
        <table>${(c.orders || []).map(o => `<tr class="row" data-o="${esc(o.id)}"><td>${esc(o.id)}</td><td>${d(o.created_at)}</td><td>${esc(o.product_title || o.product_id)}</td><td>${badge(o)}</td><td>${rub(o.total)}</td></tr>`).join('')}</table></div>`
        : '<p class="meta" style="margin:0 0 28px">отправителя нет среди покупателей и подписчиков</p>'}
      <label class="field"><span>Ответ</span><textarea id="rText" style="min-height:160px"></textarea></label>
      <button class="btn" id="rSend" style="width:auto;padding:0 28px">Ответить</button> <span class="meta" id="rSt" style="margin-left:12px"></span>`;
    app.querySelectorAll('tr[data-o]').forEach(t => t.onclick = () => location.hash = '#order/' + t.dataset.o);
    const btn = app.querySelector('#rSend'), ta = app.querySelector('#rText'), st = app.querySelector('#rSt');
    btn.onclick = async () => { const text = ta.value; if (!text.trim()) { st.textContent = 'пустой ответ'; return; }
      btn.disabled = true; st.textContent = 'отправляю…';
      try { const r = await A('admin/reply', { method: 'POST', body: { uid: l.uid != null ? l.uid : uid, text } }); if (!r.ok) throw Object.assign(new Error('not_ok'), { data: r }); st.textContent = 'ответ ушёл'; ta.value = ''; }
      catch (e) { if (e.code === 401) return fail(e); st.textContent = 'ошибка: ' + (e.data && e.data.error || e.message); }
      btn.disabled = false; };
    bindLogout();
  }

  const evRow = p => { const v = (p.variants || [])[0] || { stock: 0, reserved: 0 }; return `мероприятие · ${p.event_at ? d(p.event_at) : 'дата не задана'} · свободно ${v.stock - v.reserved} / резерв ${v.reserved}`; };
  let PF = ''; // фильтр вкладки «Товары»: '' — все (кроме книги)
  async function products() {
    const { products: allP } = await A('admin/products');
    const products = allP.filter(p => p.kind !== 'book' && (!PF || p.id === PF)); // книга — на своей вкладке
    app.innerHTML = tabs('products') + `<p style="text-align:center"><a class="btn" href="#product/new" style="width:auto;padding:0 24px;white-space:nowrap;line-height:52px;vertical-align:middle">+ Добавить товар</a></p>
      <div style="text-align:center;margin:0 0 16px"><select id="pProd" style="height:40px;border:1px solid var(--line);font:inherit;font-size:14px;padding:0 8px;background:#fff">
        <option value="">все товары</option>${allP.filter(p => p.kind !== 'book').map(p => `<option value="${esc(p.id)}" ${PF === p.id ? 'selected' : ''}>${esc(p.title)}${p.active ? '' : ' (скрыт)'}</option>`).join('')}</select></div>
      <table><tr><th>Товар</th><th>Цена</th><th>Остатки (доступно / резерв / предзаказ)</th><th>Показ</th></tr>
      ${products.map(p => `<tr class="row" data-id="${p.id}"><td>${esc(p.title)}<br><small class="meta">${p.id}</small></td><td>${rub(p.price)}</td><td>${p.kind === 'event' ? evRow(p) : p.kind === 'diploma' ? 'практикум (диплом)' : p.kind === 'book' ? `книга · предзаказов ${(p.variants || []).reduce((a, v) => a + v.preorder_count, 0)} · в наличии ${(p.variants || []).reduce((a, v) => a + v.stock - v.reserved, 0)}` : p.kind === 'digital' ? `цифровой · ${p.file_key ? 'архив загружен' : 'архива нет'}${p.free_until && p.free_file_key && Date.parse(p.free_until) > Date.now() ? ' · бесплатно до ' + new Date(p.free_until).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : ''}` : (p.variants || []).map(v => `${v.size !== '-' ? v.size + ': ' : ''}${v.stock - v.reserved}/${v.reserved}/${v.preorder_count}`).join(' · ')}</td><td>${p.active ? 'да' : 'нет'}</td></tr>`).join('')}</table>`;
    app.querySelector('#pProd').onchange = e => { PF = e.target.value; products(); };
    app.querySelectorAll('tr.row').forEach(r => r.onclick = () => location.hash = '#product/' + r.dataset.id); bindLogout();
  }

  async function product(id) {
    const isNew = id === 'new';
    const p = isNew ? { id: '', title: '', description_md: '', price: '', images: [], weight_g: 300, dims_cm: { x: 30, y: 20, z: 3 }, sizes: [], preorder_allowed: false, preorder_ship_by: '', active: false, sort: 0, variants: [], kind: 'physical', file_key: '', free_file_key: '', free_until: '' }
      : (await A('admin/product', { q: { id } })).product;
    if (!p.dims_cm) p.dims_cm = { x: 30, y: 20, z: 3 }; if (!p.sizes) p.sizes = []; if (!p.variants) p.variants = []; if (!p.images) p.images = [];
    const f = (n, label, v, type = 'text', extra = '') => `<label class="field"><span>${label}</span><input name="${n}" type="${type}" value="${esc(v)}" ${extra}></label>`;
    app.innerHTML = tabs('products') + `<p class="meta"><a href="#products" style="color:inherit;text-decoration:none">← товары</a></p><form id="pf">
      ${f('id', 'Slug — адрес страницы товара (строчная латиница, цифры и дефис; например, nova-futbolka)', p.id, 'text', isNew ? '' : 'readonly')}${f('title', 'Название', p.title)}
      <label class="field"><span>Описание (абзацы — пустой строкой)</span><textarea name="description_md" style="min-height:140px">${esc(p.description_md)}</textarea></label>
      ${f('price', 'Цена, ₽', p.price, 'number', 'min="1"')}
      <label class="field"><span>Тип</span><select name="kind"><option value="physical" ${!['digital', 'event', 'diploma', 'book'].includes(p.kind) ? 'selected' : ''}>вещь (мерч)</option><option value="book" ${p.kind === 'book' ? 'selected' : ''}>книга (в «Продуктах», с доставкой)</option><option value="digital" ${p.kind === 'digital' ? 'selected' : ''}>цифровой</option><option value="event" ${p.kind === 'event' ? 'selected' : ''}>мероприятие</option><option value="diploma" ${p.kind === 'diploma' ? 'selected' : ''}>практикум (диплом)</option></select></label>
      <div id="ev"><label class="field"><span>Дата и время начала (ваше местное время)</span><input type="datetime-local" name="event_at" value="${p.event_at ? localDT(p.event_at) : ''}"></label>
        ${f('venue', 'Место (адрес)', p.venue || '')}
        <label class="field"><span>Возрастной знак</span><select name="age_mark"><option value="">—</option>${['0+', '6+', '12+', '16+', '18+'].map(a => `<option ${p.age_mark === a ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        ${f('seats', 'Свободных мест', (p.variants.find(v => v.size === '-') || { stock: 60 }).stock, 'number', 'min="0"')}</div>
      <div id="dig"><div class="meta" style="margin-bottom:6px">Архив (zip)</div><p id="arch" style="font-size:14px;margin:0 0 8px"></p>
        <input type="file" id="zip" accept=".zip,application/zip" ${isNew ? 'disabled title="сначала сохраните товар"' : ''}><p class="meta" id="zupl"></p>
        <div class="meta" style="margin:18px 0 6px">Бесплатная версия (zip, с объявлением)</div><p id="farch" style="font-size:14px;margin:0 0 8px"></p>
        <input type="file" id="fzip" accept=".zip,application/zip" ${isNew ? 'disabled title="сначала сохраните товар"' : ''}><p class="meta" id="fzupl"></p>
        <label class="field" style="margin-top:12px"><span>Бесплатно до (ваше местное время; пусто — акции нет)</span><input type="datetime-local" name="free_until" value="${p.free_until ? localDT(p.free_until) : ''}"></label>
        <p style="margin:0 0 8px"><button type="button" class="btn ghost" id="free48" style="width:auto;padding:0 18px;height:40px;line-height:40px">+48 часов от сейчас</button> <button type="button" class="btn ghost" id="freeoff" style="width:auto;padding:0 18px;height:40px;line-height:40px">без акции</button></p>
        <p class="meta" id="freest"></p></div>
      <div id="phys">${f('sizes', 'Размеры через запятую (пусто — без размера)', p.sizes.join(', '))}
      <label class="field"><span>Общий пул заготовок (если выбран — остатки и коды ЧЗ общие для всех принтов этого цвета)</span><select name="stock_pool"><option value="" ${!p.stock_pool ? 'selected' : ''}>нет (свой остаток)</option><option value="pool:white" ${p.stock_pool === 'pool:white' ? 'selected' : ''}>Белые заготовки (pool:white)</option><option value="pool:black" ${p.stock_pool === 'pool:black' ? 'selected' : ''}>Чёрные заготовки (pool:black)</option></select></label>
      <div class="meta" style="margin-bottom:6px">${p.stock_pool ? `Остатки из общего пула <b>${esc(p.stock_pool)}</b> (меняются через пул)` : 'Остатки по размерам'}</div><div class="stock" id="stock"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:10px;margin-top:14px">${f('weight_g', 'Вес, г', p.weight_g, 'number')}${f('dx', 'Длина, см', p.dims_cm.x, 'number')}${f('dy', 'Ширина, см', p.dims_cm.y, 'number')}${f('dz', 'Высота, см', p.dims_cm.z, 'number')}</div>
      <label class="check"><input type="checkbox" name="preorder_allowed" ${p.preorder_allowed ? 'checked' : ''}> <span>Разрешить предзаказ, когда размера нет</span></label><label class="check"><input type="checkbox" name="marked" ${p.marked ? 'checked' : ''}> <span>Маркировка «Честный знак»: первый чек — предоплата, при отправке — закрывающий чек с кодами</span></label>${f('preorder_ship_by', 'Предзаказ: отправка до (текст, напр. «15 октября»)', p.preorder_ship_by)}</div>
      <label class="field"><span>Текст в письме после оплаты (первой строкой вместо срока отправки; пусто — обычное письмо)</span><textarea name="mail_note" rows="3">${esc(p.mail_note || '')}</textarea></label>
      <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> <span>Показывать на сайте</span></label>${f('sort', 'Порядок (меньше — выше)', p.sort, 'number')}
      <div class="meta">Фото (первое — главное; ⇠ ⇢ порядок, × удалить)</div><div class="thumbs" id="thumbs"></div>
      <input type="file" id="file" accept="image/*" multiple ${isNew ? 'disabled title="сначала сохраните товар"' : ''}><p class="meta" id="upl"></p>
      <button class="btn" style="margin-top:20px">Сохранить</button></form>
      ${isNew ? '' : '<div id="wl" style="margin-top:32px"></div><div id="mp" style="margin-top:32px"></div>'}`;
    // Заявки «сообщите, когда будет ещё» (после закрытия предзаказа). Удаление — по отзыву согласия или после письма.
    const paintWait = async () => { const el = app.querySelector('#wl'); if (!el) return;
      let ls = []; try { ls = (await A('admin/waitlist', { q: { product_id: p.id } })).waitlist; } catch (e) { el.innerHTML = '<p class="meta">заявки: не загрузились</p>'; return; }
      el.innerHTML = `<h2>Хотят ещё: ${ls.length}</h2>` + (ls.length ? `<table><tr><th>Имя</th><th>E-mail</th><th>Когда</th><th></th></tr>${ls.map(w => `<tr><td>${esc(w.name)}</td><td>${esc(w.email)}</td><td>${new Date(w.created_at).toLocaleString('ru-RU')}</td><td><a href="#" data-e="${esc(w.email)}" style="color:inherit">удалить</a></td></tr>`).join('')}</table>
        <p><a href="mailto:?bcc=${encodeURIComponent(ls.map(w => w.email).join(','))}" style="color:inherit">написать всем (в скрытой копии)</a></p>` : '<p class="meta">пока никого</p>');
      el.querySelectorAll('a[data-e]').forEach(a => a.onclick = async ev => { ev.preventDefault(); if (!confirm('Удалить заявку ' + a.dataset.e + '?')) return;
        try { await A('admin/waitlist', { method: 'DELETE', body: { product_id: p.id, email: a.dataset.e } }); paintWait(); } catch (err) { fail(err); } }); };
    paintWait();
    // Пул кодов «Честного знака»: при отправке маркированного заказа коды берутся отсюда автоматически.
    const paintPool = async () => { const el = app.querySelector('#mp'); if (!el) return;
      if (!p.marked) { el.innerHTML = ''; return; }
      const poolTarget = p.stock_pool || p.id;
      let codes = []; try { codes = (await A('admin/mark_pool', { q: { product_id: poolTarget } })).codes; } catch (e) { el.innerHTML = '<p class="meta">пул кодов: не загрузился</p>'; return; }
      el.innerHTML = `<h2>Пул кодов «Честного знака»${p.stock_pool ? ` (${esc(poolTarget)})` : ''}: ${codes.length}</h2>
        <p class="meta">При переходе заказа в «отправлен» коды подставятся сами (по коду на штуку${p.stock_pool ? ', строго по GTIN размера' : ''}). Вписанные в заказ вручную коды не трогают пул.</p>
        <label class="field"><span>Добавить коды — по одному на строку (из УПД, формат 01…21…)</span><textarea id="mpAdd" rows="4" style="font-family:monospace;font-size:13px"></textarea></label>
        <p><button class="btn ghost" id="mpBtn" style="width:auto;padding:0 20px">Добавить в пул</button> <span class="meta" id="mpMsg"></span></p>
        ${codes.length ? `<table><tr><th>Код</th><th>Добавлен</th><th></th></tr>${codes.map(c => `<tr><td style="font-family:monospace;font-size:13px">${esc(c.code)}</td><td>${new Date(c.added_at).toLocaleString('ru-RU')}</td><td><a href="#" data-c="${esc(c.code)}" style="color:inherit">удалить</a></td></tr>`).join('')}</table>` : '<p class="meta">пул пуст — при отправке маркированного заказа будет ошибка need_mark_codes, пока не добавишь коды</p>'}`;
      app.querySelector('#mpBtn').onclick = async () => { const msg = app.querySelector('#mpMsg');
        try { const r = await A('admin/mark_pool', { method: 'POST', body: { product_id: poolTarget, codes: app.querySelector('#mpAdd').value } }); msg.textContent = 'добавлено ' + r.added + ', в пуле ' + r.left; paintPool(); } catch (e) { fail(e); } };
      el.querySelectorAll('a[data-c]').forEach(a => a.onclick = async ev => { ev.preventDefault(); if (!confirm('Убрать код из пула?\n' + a.dataset.c)) return;
        try { await A('admin/mark_pool', { method: 'DELETE', body: { product_id: poolTarget, code: a.dataset.c } }); paintPool(); } catch (err) { fail(err); } }); };
    paintPool();
    const form = app.querySelector('#pf'); const F = n => form.elements.namedItem(n); // form.id/form.title — свойства элемента, не поля
    const sizesOf = () => F('sizes').value.split(',').map(s => s.trim()).filter(Boolean);
    const renderStock = () => { const want = sizesOf().length ? sizesOf() : ['-']; const cur = Object.fromEntries([...app.querySelectorAll('#stock input')].map(i => [i.dataset.s, i.value]));
      app.querySelector('#stock').innerHTML = want.map(s => { const v = p.variants.find(x => x.size === s); return `<label><span>${s === '-' ? 'штук' : s}</span><input type="number" min="0" data-s="${esc(s)}" value="${cur[s] != null ? cur[s] : (v ? v.stock : 0)}"></label>`; }).join(''); };
    F('sizes').oninput = renderStock; renderStock();
    const renderKind = () => { const k = F('kind').value, dig = k === 'digital'; app.querySelector('#phys').style.display = k === 'physical' || k === 'book' ? '' : 'none'; app.querySelector('#dig').style.display = dig ? '' : 'none'; app.querySelector('#ev').style.display = k === 'event' ? '' : 'none';
      app.querySelector('#arch').innerHTML = p.file_key ? `загружен <small class="meta">${esc(p.file_key)}</small>` : (isNew ? 'не загружен — сначала сохраните товар' : 'не загружен');
      app.querySelector('#farch').innerHTML = p.free_file_key ? `загружен <small class="meta">${esc(p.free_file_key)}</small>` : 'не загружен';
      const fu = F('free_until').value, left = fu ? new Date(fu) - Date.now() : 0;
      app.querySelector('#freest').textContent = !fu ? 'акции нет — продаётся платная версия' : left <= 0 ? 'акция закончилась — продаётся платная версия' : !p.free_file_key ? 'время задано, но бесплатного архива нет — акция не начнётся' : `акция идёт: бесплатно ещё ${Math.floor(left / 3600000)} ч ${Math.floor(left % 3600000 / 60000)} мин (после сохранения)`; };
    F('kind').onchange = renderKind; renderKind();
    F('free_until').oninput = renderKind;
    app.querySelector('#free48').onclick = () => { F('free_until').value = localDT(new Date(Date.now() + 48 * 3600000).toISOString()); renderKind(); };
    app.querySelector('#freeoff').onclick = () => { F('free_until').value = ''; renderKind(); };
    // Архив: admin/file → presigned PUT (application/zip) → ключ в file_key (или free_file_key) и сразу сохранить товар
    const uploadZip = (inputId, statusId, field) => app.querySelector(inputId).onchange = async e => {
      const file = e.target.files[0]; if (!file) return; const st = app.querySelector(statusId);
      if (!/\.zip$/i.test(file.name)) { alert('Нужен .zip'); e.target.value = ''; return; }
      st.textContent = 'загружаю ' + file.name + '…';
      try {
        const { key, put_url } = await A('admin/file', { method: 'POST', body: { product_id: p.id } });
        const r = await fetch(put_url, { method: 'PUT', headers: { 'Content-Type': 'application/zip' }, body: file }); if (!r.ok) throw new Error('upload ' + r.status);
        p[field] = key; renderKind(); st.textContent = 'загружено, сохраняю…';
        await save(); st.textContent = 'архив загружен и сохранён';
      } catch (err) { st.textContent = ''; if (err.code === 401) fail(err); else alert('Не загрузилось: ' + (err.data && err.data.error || err.message)); }
      e.target.value = '';
    };
    uploadZip('#zip', '#zupl', 'file_key'); uploadZip('#fzip', '#fzupl', 'free_file_key');
    const renderThumbs = () => { app.querySelector('#thumbs').innerHTML = p.images.map((k, i) => `<div><img src="https://storage.yandexcloud.net/antiosov-merch/${esc(k)}"><button type="button" data-i="${i}" data-m="l">⇠</button><button type="button" data-i="${i}" data-m="r" style="right:28px">⇢</button><button type="button" data-i="${i}" data-m="x" style="top:auto;bottom:2px">×</button></div>`).join('');
      app.querySelectorAll('#thumbs button').forEach(b => b.onclick = async () => { const i = +b.dataset.i; if (b.dataset.m === 'x') { if (!confirm('Удалить фото?')) return; try { await A('admin/photo', { method: 'DELETE', body: { key: p.images[i] } }); } catch (e) { fail(e); return; } p.images.splice(i, 1); }
        if (b.dataset.m === 'l' && i > 0) [p.images[i - 1], p.images[i]] = [p.images[i], p.images[i - 1]]; if (b.dataset.m === 'r' && i < p.images.length - 1) [p.images[i + 1], p.images[i]] = [p.images[i], p.images[i + 1]]; renderThumbs(); }); };
    renderThumbs();
    // Загрузка: сжать до 1600px JPEG через canvas → presigned PUT → ключ в images (сохранится с формой)
    app.querySelector('#file').onchange = async e => {
      for (const file of e.target.files) {
        app.querySelector('#upl').textContent = 'загружаю ' + file.name + '…';
        try {
          const blob = await shrink(file); const { key, put_url, content_type } = await A('admin/photo', { method: 'POST', body: { product_id: p.id, content_type: 'image/jpeg' } });
          const r = await fetch(put_url, { method: 'PUT', headers: { 'Content-Type': content_type }, body: blob }); if (!r.ok) throw new Error('upload ' + r.status);
          p.images.push(key); renderThumbs();
        } catch (err) { alert('Не загрузилось: ' + err.message); }
      }
      app.querySelector('#upl').textContent = 'готово — не забудь «Сохранить»'; e.target.value = '';
    };
    const bodyOf = () => { const b = baseOf(); return b.kind !== 'event' ? b : { ...b, event_at: F('event_at').value ? new Date(F('event_at').value).toISOString() : '', venue: F('venue').value.trim(), age_mark: F('age_mark').value, variants: [{ size: '-', stock: Math.max(0, +F('seats').value | 0) }], sizes: [] }; };
    const baseOf = () => ({ id: F('id').value.trim(), title: F('title').value, description_md: F('description_md').value, price: +F('price').value, images: p.images, weight_g: +F('weight_g').value,
        dims_cm: { x: +F('dx').value, y: +F('dy').value, z: +F('dz').value }, sizes: sizesOf(), preorder_allowed: F('preorder_allowed').checked, marked: F('marked') ? F('marked').checked : undefined, stock_pool: F('stock_pool') ? F('stock_pool').value : undefined, preorder_ship_by: F('preorder_ship_by').value, mail_note: F('mail_note') ? F('mail_note').value : undefined, active: F('active').checked, sort: +F('sort').value,
        variants: [...app.querySelectorAll('#stock input')].map(i => ({ size: i.dataset.s, stock: +i.value })), kind: F('kind').value, file_key: p.file_key || '',
        free_file_key: p.free_file_key || '', free_until: F('free_until').value ? new Date(F('free_until').value).toISOString() : '' });
    const save = () => A('admin/product', { method: 'POST', body: bodyOf() });
    form.onsubmit = async ev => { ev.preventDefault(); const body = bodyOf();
      // Slug (= id товара на сервере) проверяем до отправки: серверная ошибка называет его «id», а в форме
      // он подписан иначе — без подсказки владелец не понимал, что заполнить (жалоба 30.11.2026).
      if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(body.id)) { alert('Заполни «Slug» — адрес страницы товара.\nСтрочные латинские буквы, цифры и дефис, от 2 до 41 символа, начало — буква или цифра.\nНапример: nova-futbolka'); return; }
      try { await save(); location.hash = '#product/' + body.id; if (!isNew) product(body.id); } catch (err) { fail(err); } };
    bindLogout();
  }
  function shrink(file) { return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => b ? res(b) : rej(new Error('canvas')), 'image/jpeg', 0.86); URL.revokeObjectURL(img.src); }; img.onerror = () => rej(new Error('not an image')); img.src = URL.createObjectURL(file); }); }

  // Статьи «нехудожественных текстов» (/nonfiction/): хранятся в YDB, сайт рисует /nonfiction/text/?s=<slug>,
  // оглавление подтягивает список само. Разметка текста — nonfiction/text/article.js (предпросмотр рисует ею же).
  const ART_SLUG = /^[a-z0-9][a-z0-9-]{1,60}$/;
  async function articles() {
    const { articles: as } = await A('admin/articles');
    app.innerHTML = tabs('articles') + `<p style="text-align:center"><a class="btn" href="#article/new" style="width:auto;padding:0 24px;white-space:nowrap;line-height:52px;vertical-align:middle">+ Написать статью</a></p>
      <table><tr><th>Статья</th><th>Адрес</th><th>Показ</th><th>Обновлена</th></tr>
      ${as.map(a => `<tr class="row" data-id="${esc(a.id)}"><td>${esc(a.title)}${a.subtitle ? `<br><small class="meta">${esc(a.subtitle)}</small>` : ''}</td><td><small class="meta">/nonfiction/text/?s=${esc(a.id)}</small></td><td>${a.active ? 'да' : '<span class="meta">черновик</span>'}</td><td>${a.updated_at ? d(a.updated_at) : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="meta">статей пока нет</td></tr>'}</table>`;
    app.querySelectorAll('tr.row').forEach(r => r.onclick = () => location.hash = '#article/' + r.dataset.id);
    bindLogout();
  }

  async function article(id) {
    const isNew = id === 'new';
    const a = isNew ? { id: '', title: '', subtitle: '', body_md: '', active: false, sort: 0 }
      : (await A('admin/article', { q: { id } })).article;
    app.innerHTML = tabs('articles') + `<p class="meta"><a href="#articles" style="color:inherit;text-decoration:none">← статьи</a></p><form id="af">
      <label class="field"><span>Slug — адрес статьи (строчная латиница, цифры и дефис; например, firma-maslou)</span><input name="id" value="${esc(a.id)}" ${isNew ? '' : 'readonly'}></label>
      <label class="field"><span>Заголовок</span><input name="title" value="${esc(a.title)}" maxlength="200"></label>
      <label class="field"><span>Подпись в оглавлении (коротко; например, «эссе · как я выбираю темы»)</span><input name="subtitle" value="${esc(a.subtitle)}" maxlength="300"></label>
      <label class="field"><span>Текст. Абзацы — пустой строкой. Служебные строки: «## » раздел, «### » подраздел, «&gt; » отступление сбоку, «- » пункт списка, *звёздочки* курсив</span><textarea name="body_md" style="min-height:420px;font-size:15px;line-height:1.65">${esc(a.body_md)}</textarea></label>
      <div class="meta" style="margin:0 0 6px">Иллюстрация (строка вставится в конец текста — перенеси её, куда нужно)</div>
      <input type="file" id="aimg" accept="image/*" ${isNew ? 'disabled title="сначала сохраните статью"' : ''}><p class="meta" id="aimgst"></p>
      <label class="field"><span>Порядок в оглавлении (меньше — выше)</span><input name="sort" type="number" value="${a.sort || 0}"></label>
      <label class="check"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}> <span>Опубликовать — показывать в «Нехудожественных текстах» (без галочки статья хранится черновиком, на сайте не видна)</span></label>
      <div class="row-actions"><button class="btn" style="width:auto;padding:0 28px">Сохранить</button><button type="button" class="btn ghost" id="aprev" style="width:auto;padding:0 28px">Предпросмотр</button>${isNew ? '' : '<button type="button" class="btn ghost" id="adel" style="width:auto;padding:0 28px;border-color:#7a1c1c;color:#7a1c1c">Удалить</button>'}</div>
      <p class="meta" id="ast"></p></form>
      <div id="aprevBox" style="display:none;max-width:640px;margin:8px auto 0"></div>`;
    const form = app.querySelector('#af'); const F = n => form.elements.namedItem(n);
    form.onsubmit = async ev => { ev.preventDefault();
      const b = { id: F('id').value.trim(), title: F('title').value.trim(), subtitle: F('subtitle').value.trim(), body_md: F('body_md').value, active: F('active').checked, sort: +F('sort').value || 0 };
      if (!ART_SLUG.test(b.id)) { alert('Заполни «Slug» — адрес статьи: строчные латинские буквы, цифры и дефис, 2–61 символа.\nНапример: firma-maslou'); return; }
      if (!b.title) { alert('Нужен заголовок'); return; }
      if (!b.body_md.trim()) { alert('Пустой текст статьи'); return; }
      try { await A('admin/article', { method: 'POST', body: b });
        if (isNew) location.hash = '#article/' + b.id; else app.querySelector('#ast').textContent = 'сохранено ' + new Date().toLocaleTimeString('ru-RU');
      } catch (err) { fail(err); } };
    const del = app.querySelector('#adel');
    if (del) del.onclick = async () => { if (!confirm(`Удалить статью «${a.title}» безвозвратно?`)) return;
      try { await A('admin/article', { method: 'DELETE', body: { id: a.id } }); location.hash = '#articles'; } catch (e) { fail(e); } };
    app.querySelector('#aprev').onclick = () => { const box = app.querySelector('#aprevBox');
      const show = box.style.display === 'none'; box.style.display = show ? '' : 'none';
      if (show) box.innerHTML = `<h2 style="font-family:var(--serif);font-style:italic;font-weight:400;font-size:30px;text-transform:none;letter-spacing:0;color:var(--ink);margin:0 0 16px">${esc(F('title').value) || '(без заголовка)'}</h2>`
        + (window.renderArticle ? renderArticle(F('body_md').value) : '<p class="meta">предпросмотр недоступен</p>'); };
    // Иллюстрация: та же загрузка фото, что в товаре (admin/photo → presigned PUT); ключ — p/articles/<hex>.jpg,
    // префикс p/* в бакете публичный.
    app.querySelector('#aimg').onchange = async e => {
      const file = e.target.files[0]; if (!file) return; const st = app.querySelector('#aimgst');
      st.textContent = 'загружаю ' + file.name + '…';
      try {
        const blob = await shrink(file);
        const { key, put_url, content_type } = await A('admin/photo', { method: 'POST', body: { product_id: 'articles', content_type: 'image/jpeg' } });
        const r = await fetch(put_url, { method: 'PUT', headers: { 'Content-Type': content_type }, body: blob }); if (!r.ok) throw new Error('upload ' + r.status);
        const ta = F('body_md'); ta.value += (ta.value.trim() && !/\n\n$/.test(ta.value) ? '\n\n' : '') + `![${file.name.replace(/[[\]()]/g, '')}](https://storage.yandexcloud.net/antiosov-merch/${key})\n\n`;
        st.textContent = 'строка с иллюстрацией добавлена в конец текста — не забудь «Сохранить»';
      } catch (err) { st.textContent = ''; if (err.code === 401) fail(err); else alert('Не загрузилось: ' + (err.message || err)); }
      e.target.value = '';
    };
    bindLogout();
  }

  const CLUB_API = 'https://functions.yandexcloud.net/d4e35qqa67lcv8g2f3q2';
  const clubReq = async (route, opts = {}) => {
    const r = await fetch(`${CLUB_API}?route=${encodeURIComponent(route)}`, {
      method: opts.method || 'GET',
      headers: {
        'X-Admin-Token': token || '',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(opts.body ? { body: JSON.stringify(opts.body) } : {}),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const err = new Error(data.error || ('http_' + r.status)); err.code = r.status; err.data = data; throw err; }
    return data;
  };
  const CLUB_ST = { active: 'активна', cancelled: 'отменена (до конца)', past_due: 'просрочка', pending: 'ждёт оплаты', expired: 'истекла' };

  async function club() {
    app.innerHTML = tabs('club') + '<p class="meta" style="text-align:center">клуб грузится…</p>';
    bindLogout();
    const res = await clubReq('admin_club');
    const st = res.stats || {};
    const members = res.members || [];
    const payments = res.payments || [];
    const revRub = Math.round((st.totalRevenueKopecks || 0) / 100);

    app.innerHTML = tabs('club') + `
      <div class="summary">
        <span>Бот: <a href="https://t.me/${esc(res.botUsername || 'antiosov_bot')}" target="_blank" style="color:inherit"><b>@${esc(res.botUsername || 'antiosov_bot')}</b></a></span>
        <span>Тариф: <b>${rub(res.priceRub || 1488)} / ${res.days || 30} дн.</b></span>
        <span>Активных: <b>${st.activeSubscriptions || 0}</b>${st.cancelledActiveSubscriptions ? ` (+${st.cancelledActiveSubscriptions} отм.)` : ''}</span>
        <span>Просрочка: <b>${st.pastDueSubscriptions || 0}</b></span>
        <span>Оплат: <b>${st.confirmedPaymentsCount || 0}</b></span>
        <span>Выручка: <b>${rub(revRub)}</b></span>
      </div>

      <form id="clubGrantForm" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;justify-content:center;margin:0 0 28px;padding:16px;border:1px solid var(--line)">
        <label class="field" style="margin:0;flex:1 1 180px"><span>Telegram ID</span><input name="tgId" placeholder="132055521" required></label>
        <label class="field" style="margin:0;width:110px"><span>Дней</span><input name="days" type="number" min="1" max="3650" value="${res.days || 30}" required></label>
        <button class="btn" style="width:auto;padding:0 20px;height:44px;line-height:44px">Выдать доступ</button>
      </form>
      <p id="clubMsg" class="meta" style="text-align:center;margin:-16px 0 20px"></p>

      <h2 style="font-size:24px;margin:0 0 12px">Участники (${members.length})</h2>
      <table style="margin:0 0 32px">
        <tr><th>Telegram</th><th>Email</th><th>Статус</th><th>До</th><th>Автопродление</th><th>Действия</th></tr>
        ${members.map(m => {
          const u = m.user || {}; const s = m.subscription;
          const who = `${u.username ? '@' + esc(u.username) : esc(u.firstName || '—')}<br><small class="meta">${u.telegramId}</small>`;
          const stBadge = s ? `<span class="badge ${s.status === 'active' ? 'paid' : (s.status === 'expired' ? 'returned' : '')}">${CLUB_ST[s.status] || esc(s.status)}</span>` : '<span class="meta">без подписки</span>';
          const until = s && s.currentPeriodEnd ? dd(s.currentPeriodEnd) : '—';
          const renew = s ? (s.autoRenew ? 'вкл' : 'выкл') + (s.cardPan ? `<br><small class="meta">${esc(s.cardPan)}</small>` : '') : '—';
          return `<tr>
            <td>${who}</td>
            <td>${u.email ? esc(u.email) : '<span class="meta">—</span>'}</td>
            <td class="st">${stBadge}</td>
            <td>${until}</td>
            <td>${renew}</td>
            <td style="white-space:nowrap">
              <button class="btn ghost st-next" data-club-grant="${u.telegramId}">+30 дн.</button>
              ${s && s.status !== 'expired' ? `<button class="btn ghost st-next" style="border-color:#7a1c1c;color:#7a1c1c" data-club-revoke="${u.telegramId}">Отозвать</button>` : ''}
            </td>
          </tr>`;
        }).join('') || '<tr><td colspan="6" class="meta">пока никого</td></tr>'}
      </table>

      <h2 style="font-size:24px;margin:0 0 12px">Последние платежи (${payments.length})</h2>
      <table>
        <tr><th>Дата</th><th>Заказ</th><th>Telegram ID</th><th>Тип</th><th>Сумма</th><th>Статус</th></tr>
        ${payments.map(p => `<tr>
          <td>${d(p.createdAt)}</td>
          <td><code>${esc(p.orderId)}</code></td>
          <td>${p.telegramId}</td>
          <td>${p.kind === 'recurrent' ? 'автопродление' : (p.kind === 'rebind' ? 'смена карты' : 'первый')}</td>
          <td>${rub(Math.round((p.amountKopecks || 0) / 100))}</td>
          <td><span class="badge ${p.status === 'CONFIRMED' ? 'paid' : (p.status === 'FAILED' || p.status === 'REJECTED' ? 'returned' : '')}">${esc(p.status)}</span>${p.errorMessage ? `<br><small style="color:#7a1c1c">${esc(p.errorMessage)}</small>` : ''}</td>
        </tr>`).join('') || '<tr><td colspan="6" class="meta">платежей пока нет</td></tr>'}
      </table>`;
    bindLogout();

    const msgEl = app.querySelector('#clubMsg');
    app.querySelector('#clubGrantForm').onsubmit = async ev => {
      ev.preventDefault();
      const tgId = Number(ev.target.tgId.value.trim());
      const days = Number(ev.target.days.value);
      if (!tgId) return;
      msgEl.textContent = 'выдаю доступ…';
      try {
        const r = await clubReq('admin_grant', { method: 'POST', body: { telegramId: tgId, days } });
        msgEl.textContent = r.notified ? `доступ выдан на ${days} дн., ссылки отправлены в бот` : `доступ выдан на ${days} дн. (юзер ещё не писал боту, ссылку можно скопировать из бота)`;
        setTimeout(() => club(), 900);
      } catch (err) { msgEl.textContent = ''; fail(err); }
    };

    app.querySelectorAll('[data-club-grant]').forEach(b => b.onclick = async () => {
      const tgId = Number(b.dataset.clubGrant);
      if (!confirm(`Продлить доступ пользователю ${tgId} на 30 дней?`)) return;
      b.disabled = true;
      try { await clubReq('admin_grant', { method: 'POST', body: { telegramId: tgId, days: 30 } }); await club(); }
      catch (err) { b.disabled = false; fail(err); }
    });

    app.querySelectorAll('[data-club-revoke]').forEach(b => b.onclick = async () => {
      const tgId = Number(b.dataset.clubRevoke);
      if (!confirm(`Отозвать подписку у ${tgId} и удалить его из канала и чата?`)) return;
      b.disabled = true;
      try { await clubReq('admin_revoke', { method: 'POST', body: { telegramId: tgId } }); await club(); }
      catch (err) { b.disabled = false; fail(err); }
    });
  }

  async function route() {
    if (!token) return login();
    const h = location.hash.replace(/^#/, '') || 'orders'; const [page, arg] = h.split('/');
    try { if (page === 'orders') await orders(arg); else if (page === 'order') await order(arg); else if (page === 'products') await products(); else if (page === 'product') await product(arg); else if (page === 'articles') await articles(); else if (page === 'article') await article(arg); else if (page === 'book') await book(); else if (page === 'club') await club(); else if (page === 'mail') await mail(); else if (page === 'clients') await clients(); else if (page === 'inbox') await inbox(); else if (page === 'letter') await letter(arg); else location.hash = '#orders'; }
    catch (e) { fail(e); }
  }
  window.addEventListener('hashchange', route); route();
})();
