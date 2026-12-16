// Testes da API do Casa em Dia — rodam com o test runner do próprio Node.
// Para rodar: npm test
// Os testes sobem o servidor numa porta de teste, com um arquivo de dados
// temporário, e apagam tudo no final.

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = 3101;
const BASE = `http://localhost:${PORT}`;
const TEST_DATA = path.join(__dirname, 'data.test.json');
const MONTH = '2026-12';

let server;

before(async () => {
  if (fs.existsSync(TEST_DATA)) fs.unlinkSync(TEST_DATA);
  server = spawn('node', ['server.js'], {
    cwd: __dirname,
    env: { ...process.env, PORT: String(PORT), DATA_FILE: TEST_DATA },
  });
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${BASE}/api/summary?month=${MONTH}`);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('O servidor de teste não subiu.');
});

after(() => {
  server.kill();
  if (fs.existsSync(TEST_DATA)) fs.unlinkSync(TEST_DATA);
});

async function req(route, method = 'GET', body) {
  const res = await fetch(`${BASE}${route}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

test('adiciona receita e despesa e o resumo do mês soma certo', async () => {
  const income = await req('/api/transactions', 'POST', {
    type: 'income', description: 'Salário', category: 'Trabalho', amount: 3900, date: '2026-12-05',
  });
  assert.strictEqual(income.status, 201);
  const expense = await req('/api/transactions', 'POST', {
    type: 'expense', description: 'Mercado', category: 'Alimentação', amount: 600, date: '2026-12-06',
  });
  assert.strictEqual(expense.status, 201);

  const summary = await req(`/api/summary?month=${MONTH}`);
  assert.strictEqual(summary.status, 200);
  assert.strictEqual(summary.data.income, 3900);
  assert.strictEqual(summary.data.expense, 600);
  assert.strictEqual(summary.data.balance, 3300);
  assert.strictEqual(summary.data.byCategory['Alimentação'], 600);
});

test('rejeita lançamento sem valor válido', async () => {
  const bad = await req('/api/transactions', 'POST', {
    type: 'expense', description: 'Teste', amount: -10, date: '2026-12-06',
  });
  assert.strictEqual(bad.status, 400);
});

test('limite e simulação: gasto planejado cabe ou passa do limite', async () => {
  const limit = await req('/api/limit', 'POST', { month: MONTH, limit: 1000 });
  assert.strictEqual(limit.status, 200);
  assert.strictEqual(limit.data.limit, 1000);

  const planned = await req('/api/planned', 'POST', {
    month: MONTH, description: 'Presente', amount: 500,
  });
  assert.strictEqual(planned.status, 201);

  // Já foram gastos 600 no mês + 500 planejados = 1100 projetados, acima do limite de 1000.
  const sim = await req(`/api/simulation?month=${MONTH}`);
  assert.strictEqual(sim.status, 200);
  assert.strictEqual(sim.data.spent, 600);
  assert.strictEqual(sim.data.plannedTotal, 500);
  assert.strictEqual(sim.data.projected, 1100);
  assert.strictEqual(sim.data.fits, false);
  assert.strictEqual(sim.data.remaining, -100);
});

test('lista de compras: adiciona, marca como comprado e limpa os comprados', async () => {
  const item = await req('/api/shopping', 'POST', { name: 'Arroz', quantity: 2 });
  assert.strictEqual(item.status, 201);
  assert.strictEqual(item.data.bought, false);

  const bought = await req(`/api/shopping/${item.data.id}`, 'PUT', { bought: true });
  assert.strictEqual(bought.status, 200);
  assert.strictEqual(bought.data.bought, true);

  const cleared = await req('/api/shopping', 'DELETE');
  assert.strictEqual(cleared.status, 204);
  const list = await req('/api/shopping');
  assert.deepStrictEqual(list.data, []);
});

test('excluir lançamento remove do resumo', async () => {
  const list = await req(`/api/transactions?month=${MONTH}`);
  const first = list.data[0];
  const deleted = await req(`/api/transactions/${first.id}`, 'DELETE');
  assert.strictEqual(deleted.status, 204);
  const summary = await req(`/api/summary?month=${MONTH}`);
  assert.strictEqual(summary.data.transactions.length, list.data.length - 1);
});

test('metas de economia: cria, aporta e calcula o progresso', async () => {
  const goal = await req('/api/goals', 'POST', { name: 'Viagem', target: 1000 });
  assert.strictEqual(goal.status, 201);
  assert.strictEqual(goal.data.saved, 0);
  assert.strictEqual(goal.data.percent, 0);
  assert.strictEqual(goal.data.done, false);

  const after = await req(`/api/goals/${goal.data.id}/deposit`, 'POST', { amount: 250 });
  assert.strictEqual(after.status, 200);
  assert.strictEqual(after.data.saved, 250);
  assert.strictEqual(after.data.percent, 25);
  assert.strictEqual(after.data.remaining, 750);

  const list = await req('/api/goals');
  assert.strictEqual(list.data.length, 1);
  assert.strictEqual(list.data[0].percent, 25);
});

test('metas: rejeita valor inválido, completa em 100% e exclui', async () => {
  const bad = await req('/api/goals', 'POST', { name: 'Sem valor', target: 0 });
  assert.strictEqual(bad.status, 400);

  const list = await req('/api/goals');
  const goal = list.data[0];
  const badDeposit = await req(`/api/goals/${goal.id}/deposit`, 'POST', { amount: -5 });
  assert.strictEqual(badDeposit.status, 400);

  const done = await req(`/api/goals/${goal.id}/deposit`, 'POST', { amount: 900 });
  assert.strictEqual(done.data.percent, 100);
  assert.strictEqual(done.data.remaining, 0);
  assert.strictEqual(done.data.done, true);

  const deleted = await req(`/api/goals/${goal.id}`, 'DELETE');
  assert.strictEqual(deleted.status, 204);
  assert.deepStrictEqual((await req('/api/goals')).data, []);
});

test('health check responde ok sem expor dados da casa', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { status: 'ok', service: 'casa-em-dia' });
});

test('exporta lançamentos do mês em CSV', async () => {
  await req('/api/transactions', 'POST', {
    type: 'expense', description: 'Mercado; feira', category: 'Alimentação', amount: 123.45, date: `${MONTH}-10`,
  });
  const res = await fetch(`${BASE}/api/transactions/export.csv?month=${MONTH}`);
  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  const csv = await res.text();
  assert.match(csv, /data;tipo;descricao;categoria;valor/);
  assert.match(csv, /"Mercado; feira"/);
  assert.match(csv, /123,45/);
});

test('rejeita mês e data que não existem no calendário', async () => {
  const badMonth = await req('/api/summary?month=2026-13');
  assert.strictEqual(badMonth.status, 400);

  const badDate = await req('/api/transactions', 'POST', {
    type: 'expense', description: 'Data errada', amount: 10, date: '2026-02-31',
  });
  assert.strictEqual(badDate.status, 400);
});
