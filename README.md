# 🏠 Casa em Dia

Gestão da casa em um só lugar: controle financeiro, lista de compras e gestão doméstica, em português e pensado para o celular.

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=flat&logo=express&logoColor=white)
![Testes](https://img.shields.io/badge/testes-10%20passando-brightgreen?style=flat)

## O que faz

### Resumo
- Saldo do mês, entradas e saídas
- Gráficos de gastos por categoria e evolução do saldo no mês (desenhados em canvas, sem biblioteca externa)
- Limite mensal de gastos com simulação: mostra se o gasto planejado cabe no limite, quanto sobra ou quanto passa

### Lançamentos
- Adicionar receitas e despesas com valor, categoria e data
- Editar e excluir lançamentos
- Resumo por mês, com totais por categoria

### Metas
- Metas de economia com valor-alvo e prazo opcional (viagem, reserva...)
- Aportes registrados um a um, com barra de progresso, percentual e quanto falta
- Aviso quando a meta é atingida

### Compras
- Lista de compras da casa com quantidade
- Marcar itens como comprados, remover e limpar os já comprados
- Contador de progresso da lista

## Tema

Tema escuro azul-marinho com cartões escuros e gráficos em ciano e roxo, com alternância para o modo claro.

## Como rodar

```bash
npm install
npm start
```

Depois abra http://localhost:3000 no navegador.

Os dados ficam salvos em `data.json`, na mesma pasta. O projeto começa vazio — nenhum lançamento vem preenchido.

## Testes

```bash
npm test
```

São 10 testes automatizados. Os testes usam o test runner do próprio Node, sobem o servidor numa porta de teste e verificam o health check, o resumo do mês, o limite e a simulação, as metas de economia, a lista de compras e a exclusão de lançamentos.

## API

| Rota | O que faz |
| --- | --- |
| `GET /api/health` | Verificação de saúde da API (para monitoramento) |
| `GET /api/summary?month=AAAA-MM` | Totais, gastos por categoria e evolução do saldo do mês |
| `GET /api/transactions?month=AAAA-MM` | Lançamentos do mês |
| `POST /api/transactions` | Cria um lançamento |
| `PUT /api/transactions/:id` | Edita um lançamento |
| `DELETE /api/transactions/:id` | Exclui um lançamento |
| `GET /api/limit?month=AAAA-MM` | Limite do mês |
| `POST /api/limit` | Define (ou limpa) o limite do mês |
| `GET /api/planned?month=AAAA-MM` | Gastos planejados do mês |
| `POST /api/planned` | Adiciona um gasto planejado |
| `DELETE /api/planned/:id` | Remove um gasto planejado |
| `GET /api/simulation?month=AAAA-MM` | Simulação: gasto real + planejado contra o limite |
| `GET /api/goals` | Metas de economia com progresso calculado |
| `POST /api/goals` | Cria uma meta (nome, valor-alvo e prazo opcional) |
| `POST /api/goals/:id/deposit` | Registra um aporte na meta |
| `DELETE /api/goals/:id` | Exclui uma meta |
| `GET /api/shopping` | Lista de compras |
| `POST /api/shopping` | Adiciona um item |
| `PUT /api/shopping/:id` | Edita um item ou marca como comprado |
| `DELETE /api/shopping/:id` | Remove um item |
| `DELETE /api/shopping` | Limpa os itens já comprados |

## Tecnologias

- Node.js + Express — API REST
- HTML, CSS e JavaScript puro — painel web, sem frameworks
- `data.json` — persistência em arquivo
- Testes com o test runner do Node (`node --test`)

## Autor

Willian Muller — [@WillMuller](https://github.com/WillMuller)
