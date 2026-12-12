'use strict';

(function () {
  var STORAGE_KEY = 'finance-app-v1';
  var SEED_BUDGET = 20000000;

  var INCOME_CATEGORIES = ['حقوق', 'سرمایه\u200Cگذاری', 'فروش', 'پاداش', 'هدیه', 'سایر'];
  var EXPENSE_CATEGORIES = ['خوراک', 'حمل\u200Cونقل', 'مسکن', 'پوشاک', 'درمان', 'آموزش', 'سرگرمی', 'قبوض', 'خرید', 'سایر'];
  var CHART_COLORS = ['#2563eb', '#16a34a', '#dc2626', '#f59e0b', '#7c3aed', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569'];

  var $ = function (id) { return document.getElementById(id); };

  var els = {
    totalBalance: $('totalBalance'),
    monthIncome: $('monthIncome'),
    monthExpense: $('monthExpense'),
    budgetRemaining: $('budgetRemaining'),
    budgetRemainingHint: $('budgetRemainingHint'),
    txForm: $('txForm'),
    formTitle: $('formTitle'),
    titleInput: $('titleInput'),
    amountInput: $('amountInput'),
    categorySelect: $('categorySelect'),
    dateInput: $('dateInput'),
    noteInput: $('noteInput'),
    formError: $('formError'),
    submitBtn: $('submitBtn'),
    cancelEditBtn: $('cancelEditBtn'),
    typeButtons: document.querySelectorAll('.type-btn'),
    budgetForm: $('budgetForm'),
    budgetAmountInput: $('budgetAmountInput'),
    budgetError: $('budgetError'),
    budgetDeleteBtn: $('budgetDeleteBtn'),
    budgetProgressWrap: $('budgetProgressWrap'),
    budgetBarFill: $('budgetBarFill'),
    budgetInfoText: $('budgetInfoText'),
    searchInput: $('searchInput'),
    typeFilter: $('typeFilter'),
    categoryFilter: $('categoryFilter'),
    txList: $('txList'),
    txCount: $('txCount'),
    listEmpty: $('listEmpty'),
    donutCanvas: $('donutCanvas'),
    donutTitle: $('donutTitle'),
    donutLegend: $('donutLegend'),
    barCanvas: $('barCanvas'),
    exportBtn: $('exportBtn'),
    importBtn: $('importBtn'),
    importFile: $('importFile'),
    loadSamplesBtn: $('loadSamplesBtn'),
    clearAllBtn: $('clearAllBtn'),
    dataMsg: $('dataMsg')
  };

  var idCounter = 0;
  var selectedType = 'income';
  var editingId = null;
  var state = loadState();

  // ---------- helpers ----------

  function makeId() {
    idCounter += 1;
    return 'tx-' + Date.now().toString(36) + '-' + idCounter.toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function toDateStr(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function todayStr() { return toDateStr(new Date()); }

  function daysAgoStr(days) {
    var d = new Date();
    d.setDate(d.getDate() - days);
    return toDateStr(d);
  }

  function currentMonthStr() { return todayStr().slice(0, 7); }

  function isValidDateStr(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split('-');
    var y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function formatNum(n) {
    return new Intl.NumberFormat('fa-IR').format(n);
  }

  function formatMoney(n) { return formatNum(n) + ' تومان'; }

  function formatJalali(dateStr) {
    if (!isValidDateStr(dateStr)) return dateStr;
    var p = dateStr.split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
  }

  function normalizeDigits(s) {
    return String(s)
      .replace(/[\u06F0-\u06F9]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/[\u0660-\u0669]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); });
  }

  // Parses Persian/Arabic digits and thousand separators; returns NaN when invalid.
  function parseAmount(raw) {
    if (raw === null || raw === undefined) return NaN;
    var s = normalizeDigits(String(raw)).replace(/[\u066C,\s]/g, '');
    if (!/^\d+$/.test(s)) return NaN;
    var n = Number(s);
    return Number.isSafeInteger(n) ? n : NaN;
  }

  function normalizeForSearch(s) {
    return normalizeDigits(String(s || ''))
      .replace(/\u064A/g, '\u06CC') // ي -> ی
      .replace(/\u0643/g, '\u06A9') // ك -> ک
      .replace(/\u200C/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function categoriesFor(type) {
    return type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  }

  function allCategories() {
    var seen = {};
    var out = [];
    INCOME_CATEGORIES.concat(EXPENSE_CATEGORIES).forEach(function (c) {
      if (!seen[c]) { seen[c] = true; out.push(c); }
    });
    state.transactions.forEach(function (t) {
      if (t.category && !seen[t.category]) { seen[t.category] = true; out.push(t.category); }
    });
    return out;
  }

  // ---------- state / storage ----------

  function seedState() {
    var now = Date.now();
    function tx(i, daysAgo, title, type, amount, category, note) {
      return {
        id: 'tx-seed-' + now.toString(36) + '-' + i,
        title: title,
        type: type,
        amount: amount,
        category: category,
        date: daysAgoStr(daysAgo),
        note: note || ''
      };
    }
    return {
      transactions: [
        tx(1, 0, 'نمونه: حقوق ماهانه', 'income', 45000000, 'حقوق', 'حقوق این ماه'),
        tx(2, 2, 'نمونه: خرید هفتگی', 'expense', 1850000, 'خوراک', 'خرید بازار و سوپرمارکت'),
        tx(3, 5, 'نمونه: بنزین', 'expense', 600000, 'حمل\u200Cونقل', ''),
        tx(4, 9, 'نمونه: قبض برق', 'expense', 750000, 'قبوض', ''),
        tx(5, 14, 'نمونه: سود سرمایه‌گذاری', 'income', 3200000, 'سرمایه\u200Cگذاری', 'سود سپرده'),
        tx(6, 20, 'نمونه: خرید پوشاک', 'expense', 2400000, 'پوشاک', ''),
        tx(7, 27, 'نمونه: کتاب آموزشی', 'expense', 950000, 'آموزش', ''),
        tx(8, 33, 'نمونه: داروخانه', 'expense', 420000, 'درمان', ''),
        tx(9, 41, 'نمونه: فروش کالای دست دوم', 'income', 5400000, 'فروش', ''),
        tx(10, 49, 'نمونه: سینما و سرگرمی', 'expense', 680000, 'سرگرمی', ''),
        tx(11, 57, 'نمونه: اجاره ماهانه', 'expense', 12000000, 'مسکن', ''),
        tx(12, 66, 'نمونه: حقوق ماه گذشته', 'income', 45000000, 'حقوق', '')
      ],
      budget: SEED_BUDGET
    };
  }

  function sanitizeState(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.transactions)) return null;
    var txs = [];
    for (var i = 0; i < raw.transactions.length; i++) {
      var t = raw.transactions[i];
      if (!t || typeof t !== 'object') return null;
      if (typeof t.id !== 'string' || !t.id) return null;
      if (typeof t.title !== 'string' || !t.title.trim()) return null;
      if (t.type !== 'income' && t.type !== 'expense') return null;
      if (typeof t.amount !== 'number' || !Number.isFinite(t.amount) || t.amount <= 0) return null;
      if (typeof t.category !== 'string' || !t.category) return null;
      if (typeof t.date !== 'string' || !isValidDateStr(t.date)) return null;
      txs.push({
        id: t.id,
        title: t.title,
        type: t.type,
        amount: Math.round(t.amount),
        category: t.category,
        date: t.date,
        note: typeof t.note === 'string' ? t.note : ''
      });
    }
    var budget = (typeof raw.budget === 'number' && Number.isFinite(raw.budget) && raw.budget > 0) ? Math.round(raw.budget) : null;
    return { transactions: txs, budget: budget };
  }

  function loadState() {
    try {
      var rawText = window.localStorage.getItem(STORAGE_KEY);
      if (!rawText) {
        var seeded = seedState();
        try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded)); } catch (e) { /* storage unavailable */ }
        return seeded;
      }
      var clean = sanitizeState(JSON.parse(rawText));
      if (clean) return clean;
    } catch (e) { /* fall through to seed */ }
    var fallback = seedState();
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fallback)); } catch (e) { /* ignore */ }
    return fallback;
  }

  function saveState() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
  }

  // ---------- derived data ----------

  function monthPrefix() { return currentMonthStr(); }

  function getFiltered() {
    var q = normalizeForSearch(els.searchInput.value);
    var typeF = els.typeFilter.value;
    var catF = els.categoryFilter.value;
    var list = state.transactions.filter(function (t) {
      if (typeF !== 'all' && t.type !== typeF) return false;
      if (catF !== 'all' && t.category !== catF) return false;
      if (q) {
        var hay = normalizeForSearch(t.title + ' ' + (t.note || '') + ' ' + t.category);
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    list.sort(function (a, b) { return b.date < a.date ? -1 : (b.date > a.date ? 1 : 0); });
    return list;
  }

  // ---------- rendering ----------

  function renderAllStats() {
    var totalIncome = 0, totalExpense = 0, mIncome = 0, mExpense = 0;
    var m = monthPrefix();
    state.transactions.forEach(function (t) {
      if (t.type === 'income') {
        totalIncome += t.amount;
        if (t.date.slice(0, 7) === m) mIncome += t.amount;
      } else {
        totalExpense += t.amount;
        if (t.date.slice(0, 7) === m) mExpense += t.amount;
      }
    });
    els.totalBalance.textContent = formatMoney(totalIncome - totalExpense);
    els.monthIncome.textContent = formatMoney(mIncome);
    els.monthExpense.textContent = formatMoney(mExpense);

    if (state.budget === null || state.budget === undefined) {
      els.budgetRemaining.textContent = '—';
      els.budgetRemainingHint.textContent = 'بودجه‌ای تنظیم نشده است';
      els.budgetProgressWrap.hidden = true;
    } else {
      var remaining = state.budget - mExpense;
      els.budgetRemaining.textContent = formatMoney(remaining);
      els.budgetRemainingHint.textContent = 'از ' + formatMoney(state.budget) + ' بودجه این ماه';
      var pct = state.budget > 0 ? (mExpense / state.budget) * 100 : 0;
      els.budgetProgressWrap.hidden = false;
      els.budgetBarFill.style.width = Math.min(100, pct) + '%';
      els.budgetBarFill.className = 'budget-bar-fill' + (pct > 100 ? ' over' : (pct > 90 ? ' warning' : ''));
      els.budgetInfoText.textContent =
        formatNum(Math.round(pct * 10) / 10) + '٪ مصرف شده — ' +
        formatMoney(mExpense) + ' هزینه از ' + formatMoney(state.budget) + ' بودجه' +
        (remaining >= 0 ? ' (' + formatMoney(remaining) + ' باقی مانده)' : ' (' + formatMoney(-remaining) + ' اضافه بر بودجه)');
    }
  }

  function buildCategoryOptions(selectEl, categories, selectedValue, allLabel) {
    var html = '';
    if (allLabel) html += '<option value="all">' + escapeHtml(allLabel) + '</option>';
    categories.forEach(function (c) {
      html += '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    });
    selectEl.innerHTML = html;
    if (selectedValue && (allLabel && selectedValue === 'all' || categories.indexOf(selectedValue) !== -1)) {
      selectEl.value = selectedValue;
    }
  }

  function buildTypeCategories(preserve) {
    var current = preserve ? els.categorySelect.value : '';
    buildCategoryOptions(els.categorySelect, categoriesFor(selectedType), current, null);
    if (!els.categorySelect.value) els.categorySelect.selectedIndex = 0;
  }

  function buildCategoryFilter() {
    buildCategoryOptions(els.categoryFilter, allCategories(), els.categoryFilter.value || 'all', 'همه دسته‌بندی‌ها');
    if (!els.categoryFilter.value) els.categoryFilter.value = 'all';
  }

  function renderList() {
    var list = getFiltered();
    els.txCount.textContent = formatNum(list.length) + ' تراکنش';
    els.listEmpty.hidden = list.length !== 0;
    els.txList.innerHTML = list.map(function (t) {
      var sign = t.type === 'income' ? '+' : '−';
      return '<li class="tx-item">' +
        '<div class="tx-info">' +
          '<div class="tx-title">' + escapeHtml(t.title) + '</div>' +
          '<span class="tx-note">' + (t.note ? escapeHtml(t.note) : '') + '</span>' +
          '<div class="tx-meta">' +
            '<span class="chip">' + escapeHtml(t.category) + '</span>' +
            '<span>' + escapeHtml(formatJalali(t.date)) + '</span>' +
          '</div>' +
        '</div>' +
        '<span class="tx-amount ' + t.type + '">' + escapeHtml(sign + ' ' + formatNum(t.amount)) + ' تومان</span>' +
        '<span class="tx-actions">' +
          '<button type="button" class="icon-btn edit" data-action="edit" data-id="' + escapeHtml(t.id) + '">ویرایش</button>' +
          '<button type="button" class="icon-btn del" data-action="delete" data-id="' + escapeHtml(t.id) + '">حذف</button>' +
        '</span>' +
      '</li>';
    }).join('');
  }

  // ---------- charts ----------

  function setupCanvas(canvas) {
    var dpr = window.devicePixelRatio || 1;
    var cssW = canvas.clientWidth || 320;
    var cssH = 220;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    var ctx = canvas.getContext('2d');
    if (ctx && ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: cssW, h: cssH };
  }

  function drawDonut() {
    var m = monthPrefix();
    var totals = {};
    var total = 0;
    state.transactions.forEach(function (t) {
      if (t.type !== 'expense') return;
      if (t.date.slice(0, 7) !== m) return;
      totals[t.category] = (totals[t.category] || 0) + t.amount;
      total += t.amount;
    });
    var scopeLabel = 'هزینه‌های این ماه بر اساس دسته‌بندی';
    if (total === 0) {
      totals = {};
      total = 0;
      state.transactions.forEach(function (t) {
        if (t.type !== 'expense') return;
        totals[t.category] = (totals[t.category] || 0) + t.amount;
        total += t.amount;
      });
      scopeLabel = 'هزینه‌ها بر اساس دسته‌بندی (همه دوره)';
    }
    els.donutTitle.textContent = scopeLabel;

    var s = setupCanvas(els.donutCanvas);
    var ctx = s.ctx;
    if (!ctx) return;
    var cx = s.w / 2, cy = s.h / 2;
    var outer = Math.min(s.w, s.h) / 2 - 10;
    var inner = outer * 0.55;

    if (total === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, outer, 0, Math.PI * 2);
      ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
      ctx.fillStyle = '#e5e7eb';
      ctx.fill();
      els.donutLegend.innerHTML = '<li>هزینه‌ای ثبت نشده است.</li>';
      return;
    }

    var entries = Object.keys(totals).map(function (k) { return { label: k, value: totals[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
    var start = -Math.PI / 2;
    entries.forEach(function (e, i) {
      var frac = e.value / total;
      var end = start + frac * Math.PI * 2;
      ctx.beginPath();
      if (frac >= 0.999999) {
        ctx.arc(cx, cy, outer, 0, Math.PI * 2);
        ctx.arc(cx, cy, inner, 0, Math.PI * 2, true);
      } else {
        ctx.arc(cx, cy, outer, start, end);
        ctx.arc(cx, cy, inner, end, start, true);
      }
      ctx.closePath();
      ctx.fillStyle = CHART_COLORS[i % CHART_COLORS.length];
      ctx.fill();
      start = end;
    });
    ctx.fillStyle = '#374151';
    ctx.font = '12px Tahoma, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('مجموع: ' + formatMoney(total), cx, cy + 4);

    els.donutLegend.innerHTML = entries.map(function (e, i) {
      var pct = Math.round((e.value / total) * 1000) / 10;
      return '<li><span class="legend-swatch" style="background:' + CHART_COLORS[i % CHART_COLORS.length] + '"></span>' +
        '<span>' + escapeHtml(e.label) + '</span>' +
        '<span class="legend-amount">' + escapeHtml(formatMoney(e.value)) + ' (' + escapeHtml(formatNum(pct)) + '٪)</span></li>';
    }).join('');
  }

  function drawBars() {
    var s = setupCanvas(els.barCanvas);
    var ctx = s.ctx;
    if (!ctx) return;

    var buckets = [];
    var now = new Date();
    for (var i = 5; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      var key = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
      buckets.push({ key: key, date: d, income: 0, expense: 0 });
    }
    state.transactions.forEach(function (t) {
      var k = t.date.slice(0, 7);
      buckets.forEach(function (b) {
        if (b.key === k) { if (t.type === 'income') b.income += t.amount; else b.expense += t.amount; }
      });
    });

    var max = 1;
    buckets.forEach(function (b) { max = Math.max(max, b.income, b.expense); });

    var padTop = 14, padBottom = 28, padSide = 8;
    var plotH = s.h - padTop - padBottom;
    var plotW = s.w - padSide * 2;
    var slotW = plotW / buckets.length;
    var barW = Math.max(6, slotW * 0.3);
    var labelFmt = new Intl.DateTimeFormat('fa-IR', { month: 'long' });

    // baseline
    ctx.strokeStyle = '#d1d5db';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padSide, padTop + plotH);
    ctx.lineTo(s.w - padSide, padTop + plotH);
    ctx.stroke();

    // RTL: oldest bucket on the right
    buckets.forEach(function (b, idx) {
      var slotRight = s.w - padSide - idx * slotW;
      var slotLeft = slotRight - slotW;
      var groupW = barW * 2 + 4;
      var gx = slotLeft + (slotW - groupW) / 2;

      var ih = (b.income / max) * plotH;
      var eh = (b.expense / max) * plotH;
      var base = padTop + plotH;

      ctx.fillStyle = '#16a34a';
      if (ih > 0) ctx.fillRect(gx, base - ih, barW, ih);
      ctx.fillStyle = '#dc2626';
      if (eh > 0) ctx.fillRect(gx + barW + 4, base - eh, barW, eh);

      ctx.fillStyle = '#6b7280';
      ctx.font = '11px Tahoma, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labelFmt.format(b.date), slotLeft + slotW / 2, base + 18);
    });
  }

  function drawCharts() {
    drawDonut();
    drawBars();
  }

  function renderAll() {
    renderAllStats();
    buildCategoryFilter();
    renderList();
    drawCharts();
  }

  // ---------- form handling ----------

  function showError(el, msg) {
    if (msg) {
      el.textContent = msg;
      el.hidden = false;
    } else {
      el.textContent = '';
      el.hidden = true;
    }
  }

  function setSelectedType(type) {
    selectedType = type;
    Array.prototype.forEach.call(els.typeButtons, function (btn) {
      var active = btn.getAttribute('data-type') === type;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    buildTypeCategories(true);
  }

  function resetForm() {
    editingId = null;
    els.txForm.reset();
    els.dateInput.value = todayStr();
    setSelectedType('income');
    els.categorySelect.selectedIndex = 0;
    els.formTitle.textContent = 'ثبت تراکنش جدید';
    els.submitBtn.textContent = 'ثبت تراکنش';
    els.cancelEditBtn.hidden = true;
    showError(els.formError, '');
  }

  els.typeButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      setSelectedType(btn.getAttribute('data-type'));
    });
  });

  els.txForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var title = els.titleInput.value.trim();
    if (!title) { showError(els.formError, 'عنوان تراکنش را وارد کنید.'); return; }
    var amount = parseAmount(els.amountInput.value);
    if (!isFinite(amount) || amount <= 0) { showError(els.formError, 'مبلغ معتبر و بزرگ‌تر از صفر وارد کنید.'); return; }
    var date = els.dateInput.value || todayStr();
    if (!isValidDateStr(date)) { showError(els.formError, 'تاریخ معتبر وارد کنید.'); return; }
    var category = els.categorySelect.value;
    if (!category) { showError(els.formError, 'دسته‌بندی را انتخاب کنید.'); return; }

    var note = els.noteInput.value.trim();
    if (editingId) {
      for (var i = 0; i < state.transactions.length; i++) {
        if (state.transactions[i].id === editingId) {
          state.transactions[i] = { id: editingId, title: title, type: selectedType, amount: amount, category: category, date: date, note: note };
          break;
        }
      }
    } else {
      state.transactions.push({ id: makeId(), title: title, type: selectedType, amount: amount, category: category, date: date, note: note });
    }
    saveState();
    resetForm();
    renderAll();
  });

  els.cancelEditBtn.addEventListener('click', function () { resetForm(); });

  els.txList.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.getAttribute('data-action');
    var id = btn.getAttribute('data-id');
    var tx = null;
    for (var i = 0; i < state.transactions.length; i++) {
      if (state.transactions[i].id === id) { tx = state.transactions[i]; break; }
    }
    if (!tx) return;
    if (action === 'edit') {
      editingId = tx.id;
      setSelectedType(tx.type);
      els.titleInput.value = tx.title;
      els.amountInput.value = formatNum(tx.amount);
      if (els.categorySelect.value !== tx.category) {
        // category may be a custom (imported) value not in the default list
        var opt = document.createElement('option');
        opt.value = tx.category;
        opt.textContent = tx.category;
        els.categorySelect.appendChild(opt);
        els.categorySelect.value = tx.category;
      }
      els.dateInput.value = tx.date;
      els.noteInput.value = tx.note || '';
      els.formTitle.textContent = 'ویرایش تراکنش';
      els.submitBtn.textContent = 'ویرایش تراکنش';
      els.cancelEditBtn.hidden = false;
      showError(els.formError, '');
      els.titleInput.focus();
    } else if (action === 'delete') {
      if (!window.confirm('تراکنش «' + tx.title + '» حذف شود؟')) return;
      state.transactions = state.transactions.filter(function (t) { return t.id !== id; });
      if (editingId === id) resetForm();
      saveState();
      renderAll();
    }
  });

  // ---------- budget ----------

  els.budgetForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var amount = parseAmount(els.budgetAmountInput.value);
    if (!isFinite(amount) || amount <= 0) {
      showError(els.budgetError, 'مبلغ بودجه را معتبر و بزرگ‌تر از صفر وارد کنید.');
      return;
    }
    showError(els.budgetError, '');
    state.budget = amount;
    saveState();
    renderAllStats();
    setDataMsg('بودجه ماهانه ذخیره شد: ' + formatMoney(amount));
  });

  els.budgetDeleteBtn.addEventListener('click', function () {
    state.budget = null;
    els.budgetAmountInput.value = '';
    saveState();
    renderAllStats();
    setDataMsg('بودجه حذف شد.');
  });

  // ---------- filters ----------

  els.searchInput.addEventListener('input', renderList);
  els.typeFilter.addEventListener('change', renderList);
  els.categoryFilter.addEventListener('change', renderList);

  // ---------- data management ----------

  function setDataMsg(msg) { els.dataMsg.textContent = msg || ''; }

  els.exportBtn.addEventListener('click', function () {
    var payload = { app: 'finance-app-v1', version: 1, exportedAt: new Date().toISOString(), transactions: state.transactions, budget: state.budget };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'finance-backup.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setDataMsg('خروجی JSON دانلود شد.');
  });

  els.importBtn.addEventListener('click', function () { els.importFile.click(); });

  els.importFile.addEventListener('change', function () {
    var file = els.importFile.files && els.importFile.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var clean = sanitizeState(data);
        if (!clean) throw new Error('ساختار فایل معتبر نیست.');
        if (!window.confirm('داده‌های فایل جایگزین داده‌های فعلی شوند؟')) { setDataMsg('ورودی لغو شد.'); return; }
        // de-duplicate ids
        var seen = {};
        clean.transactions.forEach(function (t) {
          if (seen[t.id]) t.id = t.id + '-' + makeId();
          seen[t.id] = true;
        });
        state = clean;
        editingId = null;
        saveState();
        resetForm();
        renderAll();
        setDataMsg('داده‌ها با موفقیت وارد شدند.');
      } catch (e) {
        setDataMsg('خطا در خواندن فایل: ' + (e && e.message ? e.message : 'فایل JSON معتبر نیست.'));
      } finally {
        els.importFile.value = '';
      }
    };
    reader.onerror = function () {
      setDataMsg('خطا در خواندن فایل.');
      els.importFile.value = '';
    };
    reader.readAsText(file);
  });

  els.clearAllBtn.addEventListener('click', function () {
    if (!window.confirm('همه تراکنش‌ها حذف شوند؟ این کار قابل بازگشت نیست.')) return;
    state.transactions = [];
    editingId = null;
    saveState();
    resetForm();
    renderAll();
    setDataMsg('همه تراکنش‌ها حذف شدند.');
  });

  els.loadSamplesBtn.addEventListener('click', function () {
    if (!window.confirm('داده‌های نمونه جایگزین داده‌های فعلی شوند؟')) return;
    state = seedState();
    editingId = null;
    saveState();
    resetForm();
    renderAll();
    setDataMsg('داده‌های نمونه بارگذاری شدند.');
  });

  window.addEventListener('resize', drawCharts);

  // ---------- init ----------

  els.dateInput.value = todayStr();
  setSelectedType('income');
  els.categorySelect.selectedIndex = 0;
  renderAll();
})();
