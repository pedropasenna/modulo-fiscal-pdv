// exemplo.ts — roda: node exemplo.ts  (Node 22.18+ executa TypeScript direto)
import { apurar, montarDRE, planejarDistribuicao, compararRegimes, calcularIbsCbsItem } from "./motor.ts";
import type { Empresa, DadosMes } from "./motor.ts";
import { PARAMETROS_2026, PARAMETROS_2027_PROJECAO } from "./parametros.ts";

const loja: Empresa = {
  cnpjRaiz: "12345678",
  regime: "SIMPLES",
  atividade: "COMERCIO",
  anexo: "I",
  uf: "GO",
  escrituracaoContabil: false,
  socios: [
    { nome: "Sócio A", participacao: 0.6 },
    { nome: "Sócio B", participacao: 0.4 },
  ],
};

const outubro: DadosMes = {
  competencia: "2026-10",
  receitaBruta: 120_000,
  devolucoes: 1_500,
  receitaComST: 30_000,
  receitaMonofasica: 10_000,
  cmv: 66_000,
  compras: 70_000,
  despesas: [
    { categoria: "ALUGUEL", valor: 6_000, geraCreditoPisCofins: true },
    { categoria: "ENERGIA", valor: 1_800, geraCreditoPisCofins: true },
    { categoria: "AGUA", valor: 250 },
    { categoria: "INTERNET", valor: 300 },
    { categoria: "TAXA_CARTAO", valor: 2_100 },
    { categoria: "CONTADOR", valor: 900 },
    { categoria: "SOFTWARE", valor: 400 },
    { categoria: "MARKETING", valor: 1_500 },
  ],
  salarios: 9_000,
  qtdFuncionarios: 4,
  proLabore: 3_242,
  rbt12: 1_300_000,
  folha12: 140_000,
  receitaAcumuladaAnoAntes: 1_050_000,
  icmsDebitos: 15_200,
  icmsCreditos: 9_800,
};

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ap = apurar(loja, outubro, PARAMETROS_2026);
console.log(`\n=== ${ap.regime} ${ap.competencia} ===`);
for (const t of ap.tributos)
  console.log(
    `${t.codigo.padEnd(14)} ${t.nome.padEnd(58)} ${fmt(t.valor).padStart(14)}  ${t.guia}${t.obs ? "  · " + t.obs : ""}`,
  );
console.log(`TOTAL ${fmt(ap.totalTributos)}  | carga ${(ap.cargaEfetiva * 100).toFixed(2)}%`);
ap.alertas.forEach((a) => console.log("⚠ " + a));

const dre = montarDRE(outubro, ap);
console.log("\nDRE", dre);

const dist = planejarDistribuicao(loja, outubro, ap, dre, PARAMETROS_2026, 1);
console.log("\nDistribuição", JSON.stringify(dist, null, 2));

console.log("\nComparador 2026:");
for (const c of compararRegimes(loja, outubro, PARAMETROS_2026))
  console.log(
    `${c.regime.padEnd(10)} ${fmt(c.tributosMes).padStart(14)}/mês  ${fmt(c.tributosAno).padStart(16)}/ano  ${(c.carga * 100).toFixed(2)}%`,
  );

console.log("\nProjeção 2027 (CBS 11,2% cobrada) — Lucro Presumido:");
const ap27 = apurar(
  { ...loja, regime: "PRESUMIDO" },
  { ...outubro, competencia: "2027-01" },
  PARAMETROS_2027_PROJECAO,
);
for (const t of ap27.tributos) console.log(`${t.codigo.padEnd(14)} ${fmt(t.valor).padStart(14)}`);
console.log(`TOTAL ${fmt(ap27.totalTributos)}`);

console.log(
  "\nItem NFC-e 2026:",
  calcularIbsCbsItem(
    { valorItem: 100, desconto: 0, icms: 19, pis: 0.65, cofins: 3, cstIbsCbs: "000", cClassTrib: "000001" },
    PARAMETROS_2026,
  ),
);
