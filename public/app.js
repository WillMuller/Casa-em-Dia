// Casa em Dia — painel web (sem bibliotecas externas: gráficos em canvas puro).

const $ = (id) => document.getElementById(id);
const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const monthInput = $('monthInput');
monthInput.value = currentMonth();
$('txDate').value = new Date().toISOString().slice(0, 10);

async function api(route, method = 'GET', body) {
  const res = await fetch(route, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Erro na requisição.');
  }
  return res.status === 204 ? null : res.json();
}

// ---------- Gráficos (canvas) ----------

function drawBarChart(canvas, labels, values) {
  const ctx = canvas.getContext('2d');
  const W = (canvas.width = canvas.offsetWidth * 2);
  const H = (canvas.height = 360);
  ctx.clearRect(0, 0, W, H);
  if (!values.length) {
    ctx.fillStyle = '#9aa7d4';
    ctx.font = '28px system-ui';
    ctx.fillText('Sem gastos neste mês ainda.', 20, 60);
    return;
  }
  const max = Math.max(...values);
  const barW = Math.min(90, (W - 40) / values.length - 20);
  const colors = ['#22d3ee', '#a78bfa', '#34d399', '#f472b6', '#fbbf24', '#60a5fa'];
  values.forEach((v, i) => {
    const h = (v / max) * (H - 110);
    const x = 30 + i * (barW + 20);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x, H - 60 - h, barW, h);
    ctx.fillStyle = '#eef2ff';
    ctx.font = '24px system-ui';
    ctx.fillText(fmt(v), x, H - 70 - h);
    ctx.font = '22px system-ui';
    ctx.fillStyle = '#9aa7d4';
    ctx.fillText(labels[i].slice(0, 14), x, H - 24);
  });
}

function drawLineChart(canvas, points) {
  const ctx = canvas.getContext('2d');
  const W = (canvas.width = canvas.offsetWidth * 2);
  const H = (canvas.height = 360);
  ctx.clearRect(0, 0, W, H);
  if (!points.length) return;
  const values = points.map((p) => p.balance);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  const x = (i) => 30 + (i / (points.length - 1)) * (W - 60);
  const y = (v) => H - 40 - ((v - min) / span) * (H - 90);
  ctx.strokeStyle = '#26356b';
  ctx.beginPath();
  ctx.moveTo(30, y(0));
  ctx.lineTo(W - 30, y(0));
  ctx.stroke();
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#22d3ee');
  grad.addColorStop(1, '#a78bfa');
  ctx.strokeStyle = grad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(x(i), y(p.balance)) : ctx.lineTo(x(i), y(p.balance))));
  ctx.stroke();
  ctx.fillStyle = '#eef2ff';
  ctx.font = '24px system-ui';
  ctx.fillText(`Saldo final: ${fmt(values[values.length - 1])}`, 30, 40);
}

// ---------- Resumo ----------

async function loadSummary() {
  const month = monthInput.value;
  const summary = await api(`/api/summary?month=${month}`);
  $('sumIncome').textContent = fmt(summary.income);
  $('sumExpense').textContent = fmt(summary.expense);
  $('sumBalance').textContent = fmt(summary.balance);
  $('sumBalance').className = 'value ' + (summary.balance >= 0 ? 'positive' : 'negative');

  const cats = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]);
  drawBarChart($('chartCategories'), cats.map((c) => c[0]), cats.map((c) => c[1]));
  drawLineChart($('chartBalance'), summary.evolution);

  const sim = await api(`/api/simulation?month=${month}`);
  $('limitInput').value = sim.limit ?? '';
  const plannedList = $('plannedList');
  plannedList.innerHTML = sim.planned
    .map((p) => `<p>${p.description} — ${fmt(p.amount)} <button data-planned="${p.id}" class="danger">remover</button></p>`)
    .join('');
  plannedList.querySelectorAll('[data-planned]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/planned/${btn.dataset.planned}`, 'DELETE');
      await loadSummary();
    };
  });
  const simEl = $('simResult');
  if (sim.limit === null) {
    simEl.textContent = 'Defina um limite para simular o mês.';
    simEl.className = 'muted';
  } else if (sim.fits) {
    simEl.textContent = `Cabe no limite! Gasto projetado ${fmt(sim.projected)} de ${fmt(sim.limit)} — sobram ${fmt(sim.remaining)}.`;
    simEl.className = 'sim-ok';
  } else {
    simEl.textContent = `Passa do limite em ${fmt(-sim.remaining)}! Gasto projetado ${fmt(sim.projected)} de ${fmt(sim.limit)}.`;
    simEl.className = 'sim-over';
  }
  loadTransactions(summary.transactions);
}

// ---------- Lançamentos ----------

function loadTransactions(list) {
  $('txTable').innerHTML = list
    .map((t) => `<tr>
      <td>${t.date.slice(8, 10)}/${t.date.slice(5, 7)}</td>
      <td>${t.description}</td>
      <td>${t.category}</td>
      <td class="${t.type === 'income' ? 'positive' : 'negative'}">${t.type === 'income' ? '+' : '−'} ${fmt(t.amount)}</td>
      <td><button data-tx="${t.id}" class="danger">excluir</button></td>
    </tr>`)
    .join('') || '<tr><td colspan="5" class="muted">Nenhum lançamento neste mês.</td></tr>';
  $('txTable').querySelectorAll('[data-tx]').forEach((btn) => {
    btn.onclick = async () => {
      await api(`/api/transactions/${btn.dataset.tx}`, 'DELETE');
      await loadSummary();
    };
  });
}

$('txForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/transactions', 'POST', {
      type: $('txType').value,
      description: $('txDesc').value,
      category: $('txCategory').value || 'Outros',
      amount: Number($('txAmount').value),
      date: $('txDate').value,
    });
    $('txForm').reset();
    $('txDate').value = new Date().toISOString().slice(0, 10);
    await loadSummary();
  } catch (err) {
    alert(err.message);
  }
});

$('limitForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/limit', 'POST', { month: monthInput.value, limit: Number($('limitInput').value) || null });
  await loadSummary();
});

$('plannedForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/planned', 'POST', {
      month: monthInput.value,
      description: $('plannedDesc').value,
      amount: Number($('plannedAmount').value),
    });
    $('plannedForm').reset();
    await loadSummary();
  } catch (err) {
    alert(err.message);
  }
});

// ---------- Compras ----------

async function loadShopping() {
  const items = await api('/api/shopping');
  const bought = items.filter((i) => i.bought).length;
  $('shoppingProgress').textContent = `${bought} de ${items.length} comprados`;
  $('shoppingList').innerHTML = items
    .map((i) => `<div class="shopping-item ${i.bought ? 'bought' : ''}" data-item="${i.id}">
      <span>${i.name}</span><span class="qty">x${i.quantity}</span><span class="spacer"></span>
      <button data-del="${i.id}" class="danger">remover</button>
    </div>`)
    .join('') || '<p class="muted">Lista vazia. Adicione o primeiro item acima.</p>';
  $('shoppingList').querySelectorAll('.shopping-item').forEach((el) => {
    el.addEventListener('click', async (e) => {
      if (e.target.dataset.del) return;
      const item = items.find((x) => x.id === Number(el.dataset.item));
      await api(`/api/shopping/${item.id}`, 'PUT', { bought: !item.bought });
      await loadShopping();
    });
  });
  $('shoppingList').querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await api(`/api/shopping/${btn.dataset.del}`, 'DELETE');
      await loadShopping();
    });
  });
}

$('shopForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/shopping', 'POST', { name: $('shopName').value, quantity: Number($('shopQty').value) || 1 });
  $('shopForm').reset();
  $('shopQty').value = 1;
  await loadShopping();
});

$('clearBoughtBtn').addEventListener('click', async () => {
  await api('/api/shopping', 'DELETE');
  await loadShopping();
});

// ---------- Metas de economia ----------

const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

async function loadGoals() {
  const goals = await api('/api/goals');
  $('goalList').innerHTML = goals.map((g) => `
    <div class="card goal-card">
      <div class="goal-head">
        <strong>${esc(g.name)}</strong>
        <span class="goal-percent">${g.percent.toLocaleString('pt-BR')}%</span>
      </div>
      <div class="goal-bar"><div class="goal-fill" style="width:${g.percent}%"></div></div>
      <p class="muted">${g.done
        ? `🎉 Meta atingida! Você guardou ${fmt(g.saved)} de ${fmt(g.target)}.`
        : `${fmt(g.saved)} de ${fmt(g.target)} — faltam ${fmt(g.remaining)}${g.deadline ? ` · prazo ${g.deadline.slice(8, 10)}/${g.deadline.slice(5, 7)}/${g.deadline.slice(0, 4)}` : ''}`}</p>
      <form class="goal-deposit" data-goal="${g.id}">
        <input type="number" min="0" step="0.01" placeholder="Aporte (R$)" required>
        <button type="submit">Guardar</button>
        <button type="button" class="danger" data-goal-del="${g.id}">excluir</button>
      </form>
    </div>`).join('') || '<p class="muted">Nenhuma meta ainda. Crie a primeira acima.</p>';

  $('goalList').querySelectorAll('.goal-deposit').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api(`/api/goals/${form.dataset.goal}/deposit`, 'POST', {
          amount: Number(form.querySelector('input').value),
        });
        await loadGoals();
      } catch (err) { alert(err.message); }
    });
  });
  $('goalList').querySelectorAll('[data-goal-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/goals/${btn.dataset.goalDel}`, 'DELETE');
      await loadGoals();
    });
  });
}

$('goalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/goals', 'POST', {
      name: $('goalName').value,
      target: Number($('goalTarget').value),
      deadline: $('goalDeadline').value || null,
    });
    $('goalForm').reset();
    await loadGoals();
  } catch (err) { alert(err.message); }
});

// ---------- Abas e tema ----------

document.querySelectorAll('.tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    ['resumo', 'lancamentos', 'compras', 'metas'].forEach((tab) => {
      $(`tab-${tab}`).classList.toggle('hidden', tab !== btn.dataset.tab);
    });
    if (btn.dataset.tab === 'compras') loadShopping();
    if (btn.dataset.tab === 'resumo') loadSummary();
    if (btn.dataset.tab === 'metas') loadGoals();
  });
});

$('themeBtn').addEventListener('click', () => document.body.classList.toggle('light'));
monthInput.addEventListener('change', loadSummary);

loadSummary();
loadShopping();
loadGoals();
