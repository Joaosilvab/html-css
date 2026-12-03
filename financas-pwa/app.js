/* Minhas Finanças — controle do mês: salário, contas fixas, parcelas do cartão e despesas avulsas.
   Tudo fica salvo no próprio aparelho (localStorage). */
(() => {
  'use strict';

  const KEY = 'financas-v1';
  const $ = s => document.querySelector(s);

  // ---------- Dados ----------
  // fixas:    [{ id, nome, valores: [{ desde: 'AAAA-MM', valor }], inicio, fim? }]
  // parcelas: [{ id, nome, valor (de cada parcela), n (total de parcelas), inicio: 'AAAA-MM' (mês da 1ª) }]
  // meses:    { 'AAAA-MM': { salario?, avulsas: [{ id, nome, valor }], fixas: { id: { valor?, oculta? } }, pagos: { 'f:id': true } } }
  const empty = () => ({ fixas: [], parcelas: [], meses: {} });
  let db = load();

  function load() {
    try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY)) }; }
    catch { return empty(); }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // ---------- Meses ----------
  const toKey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const addMonths = (k, n) => { const [y, m] = k.split('-').map(Number); return toKey(new Date(y, m - 1 + n, 1)); };
  const diffMonths = (a, b) => { const [ya, ma] = a.split('-').map(Number); const [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };
  const monthName = (k, short) => {
    const [y, m] = k.split('-').map(Number);
    const s = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', short ? { month: 'short', year: 'numeric' } : { month: 'long', year: 'numeric' });
    return s.replace('.', '').replace(' de ', short ? '/' : ' de ');
  };
  const today = toKey(new Date());
  let cur = today;

  const mes = (k = cur) => {
    if (!db.meses[k]) db.meses[k] = { avulsas: [], fixas: {}, pagos: {} };
    const m = db.meses[k];
    m.avulsas ||= []; m.fixas ||= {}; m.pagos ||= {};
    return m;
  };

  // ---------- Dinheiro ----------
  const fmt = v => (v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  function parseMoney(str) {
    let s = String(str || '').replace(/[R$\s]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
    const v = Number(s);
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
  }
  const r2 = v => Math.round(v * 100) / 100;

  // ---------- Cálculos do mês ----------
  function valorFixa(f, k) {
    const ov = db.meses[k]?.fixas?.[f.id];
    if (ov && ov.valor != null) return ov.valor;
    let v = 0;
    for (const x of f.valores) if (x.desde <= k) v = x.valor;
    return v;
  }
  const fixasDoMes = k => db.fixas.filter(f => f.inicio <= k && (!f.fim || k <= f.fim) && !db.meses[k]?.fixas?.[f.id]?.oculta);
  const parcelasDoMes = k => db.parcelas.filter(p => { const d = diffMonths(p.inicio, k); return d >= 0 && d < p.n; });

  // Salário: se não foi informado neste mês, usa o do mês anterior mais recente
  function salarioDoMes(k) {
    if (db.meses[k]?.salario != null) return { valor: db.meses[k].salario, herdado: false };
    const anteriores = Object.keys(db.meses).filter(x => x < k && db.meses[x].salario != null).sort();
    if (anteriores.length) return { valor: db.meses[anteriores.at(-1)].salario, herdado: true, de: anteriores.at(-1) };
    return { valor: null, herdado: false };
  }

  // ---------- Tela ----------
  function itemHTML({ key, nome, sub, valor, tag }) {
    const pago = !!db.meses[cur]?.pagos?.[key];
    return `<li class="item${pago ? ' pago' : ''}" data-key="${key}">
      <button class="pay" data-pay="${key}" aria-label="${pago ? 'Marcar como não pago' : 'Marcar como pago'}">${pago ? '✓' : ''}</button>
      <button class="info" data-edit="${key}">
        <span class="name">${esc(nome)}${tag ? `<span class="tag">${tag}</span>` : ''}</span>
        ${sub ? `<span class="sub">${sub}</span>` : ''}
      </button>
      <span class="val">${fmt(valor)}</span>
    </li>`;
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function render() {
    $('#monthLabel').textContent = monthName(cur).replace(/^./, c => c.toUpperCase()) + (cur === today ? '' : ' ↺');
    const m = db.meses[cur];
    const pagos = m?.pagos || {};
    let total = 0, pago = 0;
    const soma = (key, v) => { total += v; if (pagos[key]) pago += v; return v; };

    // Fixas
    const fixas = fixasDoMes(cur);
    let tf = 0;
    $('#listFixas').innerHTML = fixas.map(f => {
      const v = valorFixa(f, cur), key = 'f:' + f.id;
      tf += soma(key, v);
      const mudou = m?.fixas?.[f.id]?.valor != null;
      return itemHTML({ key, nome: f.nome, valor: v, sub: mudou ? 'valor só deste mês' : '' });
    }).join('') || '<li class="empty">Nenhuma conta fixa. Ex.: luz, água, internet, aluguel.</li>';
    $('#totFixas').textContent = fmt(tf);

    // Parcelas
    const parcelas = parcelasDoMes(cur);
    let tp = 0;
    $('#listParcelas').innerHTML = parcelas.map(p => {
      const num = diffMonths(p.inicio, cur) + 1, key = 'p:' + p.id;
      tp += soma(key, p.valor);
      const ultima = addMonths(p.inicio, p.n - 1);
      const sub = num === p.n ? 'última parcela 🎉' : `termina em ${monthName(ultima, true)} · faltam ${fmt(p.valor * (p.n - num))}`;
      return itemHTML({ key, nome: p.nome, valor: p.valor, tag: `${num}/${p.n}`, sub });
    }).join('') || '<li class="empty">Nenhuma parcela neste mês.</li>';
    $('#totParcelas').textContent = fmt(tp);

    // Avulsas
    const avulsas = m?.avulsas || [];
    let ta = 0;
    $('#listAvulsas').innerHTML = avulsas.map(a => {
      const key = 'a:' + a.id;
      ta += soma(key, a.valor);
      return itemHTML({ key, nome: a.nome, valor: a.valor });
    }).join('') || '<li class="empty">Nada por enquanto.</li>';
    $('#totAvulsas').textContent = fmt(ta);

    // Resumo
    total = r2(total); pago = r2(pago);
    const sal = salarioDoMes(cur);
    const inp = $('#salary');
    if (document.activeElement !== inp) inp.value = sal.valor != null ? fmt(sal.valor) : '';
    $('#salaryHint').textContent = sal.herdado ? `Mesmo valor de ${monthName(sal.de, true)} — toque para mudar` : (sal.valor == null ? 'Toque para informar quanto vai receber' : '');
    const sobra = r2((sal.valor || 0) - total);
    $('#totalDespesas').textContent = fmt(total);
    $('#sobra').textContent = fmt(sobra);
    $('#sobra').previousElementSibling.textContent = sobra < 0 ? 'Vai faltar' : 'Vai sobrar';
    $('.summary').classList.toggle('negative', sobra < 0);
    $('#jaPago').textContent = fmt(pago);
    $('#faltaPagar').textContent = fmt(r2(total - pago));

    const pct = sal.valor ? Math.min(100, total / sal.valor * 100) : (total ? 100 : 0);
    const bar = $('#barFill');
    bar.style.width = pct + '%';
    bar.className = sobra < 0 ? 'over' : pct > 85 ? 'warn' : '';
  }

  // ---------- Salário ----------
  const salary = $('#salary');
  let salaryAntes = '';
  salary.addEventListener('focus', () => {
    const s = salarioDoMes(cur);
    salary.value = salaryAntes = s.valor != null ? String(s.valor).replace('.', ',') : '';
    setTimeout(() => salary.select(), 0);
  });
  salary.addEventListener('blur', () => {
    const txt = salary.value.trim();
    const v = parseMoney(txt);
    if (txt === salaryAntes) { render(); return; } // não mudou nada
    if (txt === '') { if (db.meses[cur]) delete db.meses[cur].salario; }
    else if (!Number.isNaN(v)) mes().salario = v;
    save(); render();
  });
  salary.addEventListener('keydown', e => { if (e.key === 'Enter') salary.blur(); });

  // ---------- Navegar entre meses ----------
  $('#prevMonth').onclick = () => { cur = addMonths(cur, -1); render(); };
  $('#nextMonth').onclick = () => { cur = addMonths(cur, 1); render(); };
  $('#monthLabel').onclick = () => { cur = today; render(); };

  // ---------- Marcar como pago / editar ----------
  document.querySelector('main').addEventListener('click', e => {
    const pay = e.target.closest('[data-pay]');
    if (pay) {
      const k = pay.dataset.pay, p = mes().pagos;
      if (p[k]) delete p[k]; else p[k] = true;
      save(); render(); return;
    }
    const ed = e.target.closest('[data-edit]');
    if (ed) { openEdit(ed.dataset.edit); return; }
    const add = e.target.closest('[data-add]');
    if (add) openNew(add.dataset.add);
  });
  $('#fab').onclick = () => openNew('fixa');

  // ---------- Folha de adicionar/editar ----------
  const sheet = $('#sheet'), sheetBg = $('#sheetBg');
  const fNome = $('#fNome'), fValor = $('#fValor'), fParcelas = $('#fParcelas'), fAtual = $('#fAtual');
  let editing = null;   // { tipo, id } ou null
  let tipo = 'fixa', modo = 'parcela';

  const helps = {
    fixa: 'Aparece todo mês automaticamente (luz, água, internet, aluguel…).',
    parcela: 'Compra parcelada no cartão: aparece sozinha nos meses certos até acabar.',
    avulsa: 'Gasto que só acontece neste mês.'
  };

  function setTipo(t) {
    tipo = t;
    sheet.classList.remove('t-fixa', 't-parcela', 't-avulsa');
    sheet.classList.add('t-' + t);
    $('#typeSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.type === t));
    $('#typeHelp').textContent = helps[t];
    setModo(t === 'parcela' ? modo : 'parcela');
  }
  function setModo(md) {
    modo = md;
    $('#valorModo').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.modo === md));
    $('#fValorLabel').textContent = tipo === 'parcela' ? (md === 'total' ? 'Valor total da compra' : 'Valor de cada parcela') : 'Valor';
    preview();
  }
  $('#typeSeg').onclick = e => { const b = e.target.closest('button'); if (b && !editing) setTipo(b.dataset.type); };
  $('#valorModo').onclick = e => { const b = e.target.closest('button'); if (b) setModo(b.dataset.modo); };

  function preview() {
    if (tipo !== 'parcela') return;
    const v = parseMoney(fValor.value), n = Math.max(1, parseInt(fParcelas.value) || 1);
    const atual = Math.min(n, Math.max(1, parseInt(fAtual.value) || 1));
    if (Number.isNaN(v)) { $('#parcelaPreview').textContent = ''; return; }
    const parc = modo === 'total' ? r2(v / n) : v;
    const fim = addMonths(cur, n - atual);
    $('#parcelaPreview').textContent = `${n}x de ${fmt(parc)} (total ${fmt(parc * n)}) · última parcela em ${monthName(fim, true)}`;
  }
  [fValor, fParcelas, fAtual].forEach(i => i.addEventListener('input', preview));

  function showSheet() {
    sheetBg.hidden = false;
    setTimeout(() => fNome.focus(), 50);
  }
  function closeSheet() { sheetBg.hidden = true; editing = null; }
  $('#btnCancel').onclick = closeSheet;
  sheetBg.addEventListener('click', e => { if (e.target === sheetBg) closeSheet(); });

  function openNew(t) {
    editing = null;
    sheet.reset();
    sheet.classList.remove('fixa-edit');
    $('#typeSeg').hidden = false;
    $('#sheetTitle').textContent = 'Nova despesa';
    $('#btnSave').textContent = 'Adicionar';
    $('#dangerZone').hidden = true;
    fParcelas.value = 10; fAtual.value = 1;
    modo = 'parcela';
    setTipo(t);
    showSheet();
  }

  function openEdit(key) {
    const [t, id] = key.split(':');
    const tipoNome = { f: 'fixa', p: 'parcela', a: 'avulsa' }[t];
    sheet.reset();
    editing = { tipo: tipoNome, id };
    $('#typeSeg').hidden = true;
    $('#btnSave').textContent = 'Salvar';
    modo = 'parcela';
    setTipo(tipoNome);
    sheet.classList.toggle('fixa-edit', tipoNome === 'fixa');
    const dz = $('#dangerZone');
    dz.hidden = false;

    if (tipoNome === 'fixa') {
      const f = db.fixas.find(x => x.id === id);
      $('#sheetTitle').textContent = 'Editar conta fixa';
      fNome.value = f.nome;
      fValor.value = String(valorFixa(f, cur)).replace('.', ',');
      $('#fProximos').checked = true;
      dz.innerHTML = `<button type="button" class="btn danger" data-act="ocultar">Tirar só deste mês</button>
                      <button type="button" class="btn danger" data-act="parar">Parar de cobrar a partir deste mês</button>`;
    } else if (tipoNome === 'parcela') {
      const p = db.parcelas.find(x => x.id === id);
      $('#sheetTitle').textContent = 'Editar compra parcelada';
      fNome.value = p.nome;
      fValor.value = String(p.valor).replace('.', ',');
      fParcelas.value = p.n;
      fAtual.value = diffMonths(p.inicio, cur) + 1;
      dz.innerHTML = `<button type="button" class="btn danger" data-act="excluir">Excluir compra (todas as parcelas)</button>`;
    } else {
      const a = mes().avulsas.find(x => x.id === id);
      $('#sheetTitle').textContent = 'Editar despesa';
      fNome.value = a.nome;
      fValor.value = String(a.valor).replace('.', ',');
      dz.innerHTML = `<button type="button" class="btn danger" data-act="excluir">Excluir despesa</button>`;
    }
    preview();
    showSheet();
  }

  $('#dangerZone').onclick = e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act || !editing) return;
    const { tipo: t, id } = editing;
    const m = mes();
    if (t === 'fixa') {
      const f = db.fixas.find(x => x.id === id);
      if (act === 'ocultar') {
        m.fixas[id] = { ...m.fixas[id], oculta: true };
        toast(`"${f.nome}" tirada de ${monthName(cur, true)}`);
      } else if (act === 'parar') {
        if (!confirm(`Parar de cobrar "${f.nome}" a partir de ${monthName(cur)}? Os meses anteriores continuam iguais.`)) return;
        if (cur <= f.inicio) db.fixas = db.fixas.filter(x => x.id !== id);
        else f.fim = addMonths(cur, -1);
        toast(`"${f.nome}" não será mais cobrada`);
      }
    } else if (t === 'parcela') {
      const p = db.parcelas.find(x => x.id === id);
      if (!confirm(`Excluir "${p.nome}" e todas as parcelas?`)) return;
      db.parcelas = db.parcelas.filter(x => x.id !== id);
    } else {
      if (!confirm('Excluir esta despesa?')) return;
      m.avulsas = m.avulsas.filter(x => x.id !== id);
    }
    const prefix = { fixa: 'f:', parcela: 'p:', avulsa: 'a:' }[t];
    if (t !== 'fixa' || act !== 'ocultar') delete m.pagos[prefix + id];
    save(); closeSheet(); render();
  };

  sheet.addEventListener('submit', e => {
    e.preventDefault();
    const nome = fNome.value.trim();
    const v = parseMoney(fValor.value);
    if (!nome) { fNome.focus(); return; }
    if (Number.isNaN(v) || v < 0) { toast('Valor inválido. Ex.: 150,90'); fValor.focus(); return; }
    const m = mes();

    if (tipo === 'fixa') {
      if (editing) {
        const f = db.fixas.find(x => x.id === editing.id);
        f.nome = nome;
        if ($('#fProximos').checked) {
          // muda deste mês em diante, sem mexer nos meses anteriores
          f.valores = f.valores.filter(x => x.desde < cur).concat({ desde: cur, valor: v });
          for (const k of Object.keys(db.meses)) if (k >= cur && db.meses[k].fixas?.[f.id]) delete db.meses[k].fixas[f.id].valor;
        } else {
          m.fixas[f.id] = { ...m.fixas[f.id], valor: v };
        }
      } else {
        db.fixas.push({ id: uid(), nome, valores: [{ desde: cur, valor: v }], inicio: cur });
      }
    } else if (tipo === 'parcela') {
      const n = Math.min(120, Math.max(1, parseInt(fParcelas.value) || 1));
      const atual = Math.min(n, Math.max(1, parseInt(fAtual.value) || 1));
      const valor = modo === 'total' ? r2(v / n) : v;
      const inicio = addMonths(cur, -(atual - 1));
      if (editing) Object.assign(db.parcelas.find(x => x.id === editing.id), { nome, valor, n, inicio });
      else db.parcelas.push({ id: uid(), nome, valor, n, inicio });
    } else {
      if (editing) Object.assign(m.avulsas.find(x => x.id === editing.id), { nome, valor: v });
      else m.avulsas.push({ id: uid(), nome, valor: v });
    }
    save(); closeSheet(); render();
  });

  // ---------- Menu: backup e instalar ----------
  const menuBg = $('#menuBg');
  $('#btnMenu').onclick = () => { menuBg.hidden = false; };
  $('#btnCloseMenu').onclick = () => { menuBg.hidden = true; };
  menuBg.addEventListener('click', e => { if (e.target === menuBg) menuBg.hidden = true; });

  $('#btnExport').onclick = async () => {
    const json = JSON.stringify(db, null, 2);
    const name = `financas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Backup Finanças' }); return; }
    } catch (err) { if (err.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#fileImport').onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !Array.isArray(data.fixas) || !Array.isArray(data.parcelas) || typeof data.meses !== 'object') throw 0;
      if (!confirm('Substituir os dados atuais pela cópia de segurança?')) return;
      db = { ...empty(), ...data }; save(); render();
      menuBg.hidden = true; toast('Cópia restaurada ✓');
    } catch { toast('Arquivo inválido'); }
  };

  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#btnInstall').hidden = false; });
  $('#btnInstall').onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#btnInstall').hidden = true; };

  // ---------- Aviso rápido ----------
  let toastT;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
  }

  // ---------- Offline / atualização ----------
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
        reg.update();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(() => {});
    });
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      if (/INPUT/.test(document.activeElement?.tagName || '')) return;
      reloaded = true; location.reload();
    });
  }

  window.addEventListener('storage', e => { if (e.key === KEY) { db = load(); render(); } });

  render();
})();
