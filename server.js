// Casa em Dia — API REST em Node.js + Express
// Gestão da casa: controle financeiro, lista de compras e gestão doméstica.
// Os dados ficam salvos em data.json, na mesma pasta.

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// GET /api/health — verificação rápida de que a API está no ar
// (para monitoramento e Docker). Não expõe nenhum dado da casa.
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', service: 'casa-em-dia' });
});

// ---------- Persistência (arquivo JSON) ----------

function emptyData() {
  return {
    transactions: [],
    shopping: [],
    plannedExpenses: [],
    limits: {},
    goals: [],
    nextTransactionId: 1,
    nextShoppingId: 1,
    nextPlannedId: 1,
    nextGoalId: 1,
  };
}

function loadData() {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return { ...emptyData(), ...data };
  } catch {
    return emptyData();
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

// ---------- Validação ----------

function isNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isMonth(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
  const month = Number(value.slice(5, 7));
  return month >= 1 && month <= 12;
}

// Data de verdade no calendário: rejeita 2026-02-31, 2026-13-01 etc.
function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function monthOf(date) {
  return typeof date === 'string' ? date.slice(0, 7) : '';
}

function validateTransaction(body) {
  if (!body || (body.type !== 'income' && body.type !== 'expense')) {
    return 'O tipo precisa ser "income" (receita) ou "expense" (despesa).';
  }
  if (typeof body.description !== 'string' || !body.description.trim()) {
    return 'A descrição é obrigatória.';
  }
  if (!isNumber(body.amount) || body.amount <= 0) {
    return 'O valor precisa ser um número maior que zero.';
  }
  if (!isDate(body.date)) {
    return 'A data precisa ser uma data válida no formato AAAA-MM-DD.';
  }
  if (body.category !== undefined && typeof body.category !== 'string') {
    return 'A categoria precisa ser um texto.';
  }
  return null;
}

function validateShoppingItem(body) {
  if (!body || typeof body.name !== 'string' || !body.name.trim()) {
    return 'O item precisa de um nome.';
  }
  if (body.quantity !== undefined && (!Number.isInteger(body.quantity) || body.quantity < 1)) {
    return 'A quantidade precisa ser um número inteiro maior ou igual a 1.';
  }
  return null;
}

// ---------- Resumo do mês ----------

function monthSummary(data, month) {
  const list = data.transactions.filter((t) => monthOf(t.date) === month);
  let income = 0;
  let expense = 0;
  const byCategory = {};
  for (const t of list) {
    if (t.type === 'income') {
      income += t.amount;
    } else {
      expense += t.amount;
      const cat = t.category || 'Outros';
      byCategory[cat] = (byCategory[cat] || 0) + t.amount;
    }
  }
  // Evolução do saldo no mês, dia a dia
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const evolution = [];
  let running = 0;
  const byDay = {};
  for (const t of list) {
    const day = Number(t.date.slice(8, 10));
    byDay[day] = (byDay[day] || 0) + (t.type === 'income' ? t.amount : -t.amount);
  }
  for (let day = 1; day <= daysInMonth; day++) {
    running += byDay[day] || 0;
    evolution.push({ day, balance: Math.round(running * 100) / 100 });
  }
  return {
    month,
    income: Math.round(income * 100) / 100,
    expense: Math.round(expense * 100) / 100,
    balance: Math.round((income - expense) * 100) / 100,
    byCategory,
    evolution,
    transactions: [...list].sort((a, b) => b.date.localeCompare(a.date)),
  };
}

// ---------- Rotas: lançamentos ----------

app.get('/api/summary', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  res.json(monthSummary(loadData(), month));
});

app.get('/api/transactions', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const data = loadData();
  res.json(data.transactions.filter((t) => monthOf(t.date) === month).sort((a, b) => b.date.localeCompare(a.date)));
});

// Exporta os lançamentos do mês em CSV (abre no Excel/planilha).
app.get('/api/transactions/export.csv', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const data = loadData();
  const rows = data.transactions
    .filter((t) => monthOf(t.date) === month)
    .sort((a, b) => a.date.localeCompare(b.date));
  const esc = (v) => `"${String(v).replaceAll('"', '""')}"`;
  const lines = ['data;tipo;descricao;categoria;valor'];
  for (const t of rows) {
    lines.push([t.date, t.type === 'income' ? 'receita' : 'despesa', esc(t.description), esc(t.category || 'Outros'), t.amount.toFixed(2).replace('.', ',')].join(';'));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="casa-em-dia-${month}.csv"`);
  res.send('\uFEFF' + lines.join('\n'));
});

app.post('/api/transactions', (req, res) => {
  const error = validateTransaction(req.body);
  if (error) return res.status(400).json({ error });
  const data = loadData();
  const transaction = {
    id: data.nextTransactionId++,
    type: req.body.type,
    description: req.body.description.trim(),
    category: (req.body.category || 'Outros').trim() || 'Outros',
    amount: req.body.amount,
    date: req.body.date,
  };
  data.transactions.push(transaction);
  saveData(data);
  res.status(201).json(transaction);
});

app.put('/api/transactions/:id', (req, res) => {
  const error = validateTransaction(req.body);
  if (error) return res.status(400).json({ error });
  const data = loadData();
  const t = data.transactions.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'Lançamento não encontrado.' });
  Object.assign(t, {
    type: req.body.type,
    description: req.body.description.trim(),
    category: (req.body.category || 'Outros').trim() || 'Outros',
    amount: req.body.amount,
    date: req.body.date,
  });
  saveData(data);
  res.json(t);
});

app.delete('/api/transactions/:id', (req, res) => {
  const data = loadData();
  const index = data.transactions.findIndex((x) => x.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Lançamento não encontrado.' });
  data.transactions.splice(index, 1);
  saveData(data);
  res.status(204).end();
});

// ---------- Rotas: limite mensal e simulação ----------

app.get('/api/limit', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const data = loadData();
  res.json({ month, limit: data.limits[month] ?? null });
});

app.post('/api/limit', (req, res) => {
  const { month, limit } = req.body || {};
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  if (limit !== null && (!isNumber(limit) || limit < 0)) {
    return res.status(400).json({ error: 'O limite precisa ser um número maior ou igual a zero, ou null para limpar.' });
  }
  const data = loadData();
  if (limit === null) delete data.limits[month];
  else data.limits[month] = limit;
  saveData(data);
  res.json({ month, limit: data.limits[month] ?? null });
});

app.get('/api/planned', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  res.json(loadData().plannedExpenses.filter((p) => p.month === month));
});

app.post('/api/planned', (req, res) => {
  const { month, description, amount } = req.body || {};
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  if (typeof description !== 'string' || !description.trim()) {
    return res.status(400).json({ error: 'A descrição é obrigatória.' });
  }
  if (!isNumber(amount) || amount <= 0) {
    return res.status(400).json({ error: 'O valor precisa ser um número maior que zero.' });
  }
  const data = loadData();
  const planned = { id: data.nextPlannedId++, month, description: description.trim(), amount };
  data.plannedExpenses.push(planned);
  saveData(data);
  res.status(201).json(planned);
});

app.delete('/api/planned/:id', (req, res) => {
  const data = loadData();
  const index = data.plannedExpenses.findIndex((x) => x.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Gasto planejado não encontrado.' });
  data.plannedExpenses.splice(index, 1);
  saveData(data);
  res.status(204).end();
});

// A simulação soma o que já foi gasto no mês com o que está planejado
// e compara com o limite: cabe no limite, quanto sobra ou quanto passa.
app.get('/api/simulation', (req, res) => {
  const month = req.query.month;
  if (!isMonth(month)) return res.status(400).json({ error: 'Informe o mês no formato AAAA-MM.' });
  const data = loadData();
  const summary = monthSummary(data, month);
  const planned = data.plannedExpenses.filter((p) => p.month === month);
  const plannedTotal = Math.round(planned.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
  const projected = Math.round((summary.expense + plannedTotal) * 100) / 100;
  const limit = data.limits[month] ?? null;
  res.json({
    month,
    limit,
    spent: summary.expense,
    plannedTotal,
    projected,
    remaining: limit === null ? null : Math.round((limit - projected) * 100) / 100,
    fits: limit === null ? null : projected <= limit,
    planned,
  });
});

// ---------- Rotas: metas de economia ----------

// Uma meta tem valor-alvo e quanto já foi guardado; a API devolve também
// o progresso calculado (percentual, quanto falta e se já foi atingida),
// para o painel só desenhar a barra.
function goalView(goal) {
  const percent = Math.min(100, Math.round((goal.saved / goal.target) * 1000) / 10);
  return {
    ...goal,
    percent,
    remaining: Math.round(Math.max(0, goal.target - goal.saved) * 100) / 100,
    done: goal.saved >= goal.target,
  };
}

app.get('/api/goals', (req, res) => {
  res.json(loadData().goals.map(goalView));
});

app.post('/api/goals', (req, res) => {
  const { name, target, deadline } = req.body || {};
  if (typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ error: 'A meta precisa de um nome.' });
  }
  if (!isNumber(target) || target <= 0) {
    return res.status(400).json({ error: 'O valor da meta precisa ser um número maior que zero.' });
  }
  if (deadline !== undefined && deadline !== null && deadline !== '' && !isDate(deadline)) {
    return res.status(400).json({ error: 'O prazo precisa ser uma data válida no formato AAAA-MM-DD.' });
  }
  const data = loadData();
  const goal = {
    id: data.nextGoalId++,
    name: name.trim(),
    target,
    saved: 0,
    deadline: deadline || null,
  };
  data.goals.push(goal);
  saveData(data);
  res.status(201).json(goalView(goal));
});

// Registra um aporte (dinheiro guardado) na meta.
app.post('/api/goals/:id/deposit', (req, res) => {
  const { amount } = req.body || {};
  if (!isNumber(amount) || amount <= 0) {
    return res.status(400).json({ error: 'O aporte precisa ser um número maior que zero.' });
  }
  const data = loadData();
  const goal = data.goals.find((g) => g.id === Number(req.params.id));
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  goal.saved = Math.round((goal.saved + amount) * 100) / 100;
  saveData(data);
  res.json(goalView(goal));
});

app.delete('/api/goals/:id', (req, res) => {
  const data = loadData();
  const index = data.goals.findIndex((g) => g.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Meta não encontrada.' });
  data.goals.splice(index, 1);
  saveData(data);
  res.status(204).end();
});

// ---------- Rotas: lista de compras ----------

app.get('/api/shopping', (req, res) => {
  const data = loadData();
  const items = [...data.shopping].sort((a, b) => Number(a.bought) - Number(b.bought) || a.id - b.id);
  res.json(items);
});

app.post('/api/shopping', (req, res) => {
  const error = validateShoppingItem(req.body);
  if (error) return res.status(400).json({ error });
  const data = loadData();
  const item = {
    id: data.nextShoppingId++,
    name: req.body.name.trim(),
    quantity: req.body.quantity || 1,
    bought: false,
  };
  data.shopping.push(item);
  saveData(data);
  res.status(201).json(item);
});

app.put('/api/shopping/:id', (req, res) => {
  const data = loadData();
  const item = data.shopping.find((x) => x.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: 'Item não encontrado.' });
  if (typeof req.body.bought === 'boolean') item.bought = req.body.bought;
  if (typeof req.body.name === 'string' && req.body.name.trim()) item.name = req.body.name.trim();
  if (req.body.quantity !== undefined && Number.isInteger(req.body.quantity) && req.body.quantity >= 1) {
    item.quantity = req.body.quantity;
  }
  saveData(data);
  res.json(item);
});

app.delete('/api/shopping/:id', (req, res) => {
  const data = loadData();
  const index = data.shopping.findIndex((x) => x.id === Number(req.params.id));
  if (index === -1) return res.status(404).json({ error: 'Item não encontrado.' });
  data.shopping.splice(index, 1);
  saveData(data);
  res.status(204).end();
});

app.delete('/api/shopping', (req, res) => {
  const data = loadData();
  data.shopping = data.shopping.filter((x) => !x.bought);
  saveData(data);
  res.status(204).end();
});

app.listen(PORT, () => {
  console.log(`Casa em Dia rodando em http://localhost:${PORT}`);
});
