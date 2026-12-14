// =====================================================================
// motor.ts — Motor de apuração tributária do PDV
// Calcula MEI, Simples Nacional, Lucro Presumido e Lucro Real a partir
// dos dados que o PDV já tem (vendas, CMV, compras) + despesas lançadas.
// Resultado é ESTIMATIVA gerencial: a apuração oficial é do contador.
// =====================================================================
import { parametrosPara } from "./parametros.ts";
import type { Parametros, Regime, AnexoSimples, Atividade, FaixaSimples } from "./parametros.ts";

// ---------- Tipos de entrada ----------
export interface Socio {
  nome: string;
  participacao: number;
} // 0..1

export interface Empresa {
  cnpjRaiz: string;
  regime: Regime;
  atividade: Atividade;
  anexo?: AnexoSimples; // Simples: anexo principal
  anexoSeFatorR?: AnexoSimples; // atividades do Anexo V que migram p/ III com Fator R
  tipoReceitaPresumido?: string; // COMERCIO | SERVICO | ...
  uf: string;
  aliquotaIss?: number; // 0,02 a 0,05 (Presumido/Real)
  escrituracaoContabil: boolean; // libera distribuir lucro contábil > presumido
  aplicarLC224?: boolean; // false se tiver liminar
  socios: Socio[];
}

export interface Despesa {
  categoria:
    | "ALUGUEL"
    | "ENERGIA"
    | "AGUA"
    | "INTERNET"
    | "MARKETING"
    | "TAXA_CARTAO"
    | "CONTADOR"
    | "SOFTWARE"
    | "MANUTENCAO"
    | "FRETE"
    | "OUTRAS";
  valor: number;
  geraCreditoPisCofins?: boolean; // Lucro Real: aluguel PJ, energia, frete na venda...
}

export interface DadosMes {
  competencia: string; // "2026-10"
  receitaBruta: number; // vendas do PDV no mês (sem devoluções)
  devolucoes: number;
  receitaComST: number; // parte da receita com ICMS-ST já recolhido (CSOSN 500 / CST 60)
  receitaMonofasica: number; // parte da receita com PIS/Cofins monofásico (CST 04)
  cmv: number; // custo das mercadorias VENDIDAS (custo médio x qtd)
  compras: number; // compras de mercadoria no mês (base de crédito no Real)
  despesas: Despesa[];
  salarios: number; // folha bruta do mês
  qtdFuncionarios: number;
  proLabore: number;
  rbt12: number; // receita bruta 12 meses ANTERIORES (todas as filiais)
  folha12: number; // folha + pró-labore + FGTS 12 meses (Fator R)
  receitaAcumuladaAnoAntes: number; // receita do ano até o mês anterior (LC 224)
  icmsDebitos?: number; // regime normal: soma do ICMS destacado nas saídas
  icmsCreditos?: number; // ICMS das notas de entrada
}

export interface Tributo {
  codigo: string;
  nome: string;
  base: number;
  aliquota: number;
  valor: number;
  guia: "DAS" | "DARF" | "DAE-UF" | "GUIA-MUNICIPAL" | "DCTFWeb" | "FGTS Digital" | "INFORMATIVO";
  vencimento?: string;
  obs?: string;
}

export interface Apuracao {
  regime: Regime;
  competencia: string;
  tributos: Tributo[];
  totalTributos: number;
  cargaEfetiva: number;
  alertas: string[];
}

// ---------- Utilitários ----------
const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const soma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function proximoMes(comp: string, dia: number): string {
  const [a, m] = comp.split("-").map(Number);
  const d = new Date(Date.UTC(a, m, dia)); // m (1-12) vira o mês seguinte em base 0
  return d.toISOString().slice(0, 10); // ajuste p/ dia útil: faça na camada de agenda
}

function faixaSimples(tabela: FaixaSimples[], rbt12: number): { faixa: FaixaSimples; idx: number } {
  const idx = tabela.findIndex((f) => rbt12 <= f.ate);
  return idx === -1 ? { faixa: tabela[5], idx: 5 } : { faixa: tabela[idx], idx };
}

/** Alíquota efetiva do Simples: (RBT12 x Aliq - PD) / RBT12 */
export function aliquotaEfetivaSimples(tabela: FaixaSimples[], rbt12: number): number {
  if (rbt12 <= 0) return tabela[0].aliquota; // início de atividade: 1ª faixa
  const { faixa } = faixaSimples(tabela, rbt12);
  return (rbt12 * faixa.aliquota - faixa.deduzir) / rbt12;
}

// =====================================================================
// MEI
// =====================================================================
export function calcularMEI(emp: Empresa, d: DadosMes, p: Parametros): Apuracao {
  const alertas: string[] = [];
  const inss = r2(p.salarioMinimo * p.mei.inssPctSalMin);
  const temComercio = emp.atividade !== "SERVICO";
  const temServico = emp.atividade === "SERVICO" || emp.atividade === "MISTO";
  const venc = proximoMes(d.competencia, 20);

  const tributos: Tributo[] = [
    {
      codigo: "DAS-MEI-INSS",
      nome: "INSS (5% do salário mínimo)",
      base: p.salarioMinimo,
      aliquota: p.mei.inssPctSalMin,
      valor: inss,
      guia: "DAS",
      vencimento: venc,
    },
  ];
  if (temComercio)
    tributos.push({
      codigo: "DAS-MEI-ICMS",
      nome: "ICMS fixo",
      base: 0,
      aliquota: 0,
      valor: p.mei.icmsFixo,
      guia: "DAS",
      vencimento: venc,
    });
  if (temServico)
    tributos.push({
      codigo: "DAS-MEI-ISS",
      nome: "ISS fixo",
      base: 0,
      aliquota: 0,
      valor: p.mei.issFixo,
      guia: "DAS",
      vencimento: venc,
    });

  if (d.qtdFuncionarios > 0) {
    tributos.push({
      codigo: "CPP-MEI",
      nome: "CPP patronal do empregado (3%)",
      base: d.salarios,
      aliquota: p.mei.cppEmpregadoPct,
      valor: r2(d.salarios * p.mei.cppEmpregadoPct),
      guia: "DCTFWeb",
      vencimento: venc,
    });
    tributos.push({
      codigo: "FGTS",
      nome: "FGTS (8%)",
      base: d.salarios,
      aliquota: p.folha.fgts,
      valor: r2(d.salarios * p.folha.fgts),
      guia: "FGTS Digital",
      vencimento: venc,
    });
    if (d.qtdFuncionarios > p.mei.maxEmpregados)
      alertas.push(`MEI só pode ter ${p.mei.maxEmpregados} empregado(s).`);
  }

  // Controle de limite (o MEI paga fixo, mas o limite anual é o que derruba o regime)
  const acum = d.receitaAcumuladaAnoAntes + d.receitaBruta;
  const lim = p.mei.limiteAnual;
  const pct = acum / lim;
  if (pct >= 1 + p.mei.toleranciaExcesso)
    alertas.push(
      `Receita no ano (R$ ${acum.toFixed(2)}) passou 20% do limite: desenquadramento RETROATIVO a janeiro.`,
    );
  else if (pct > 1)
    alertas.push(`Passou o limite do MEI: DAS complementar sobre o excesso e vira ME no ano seguinte.`);
  else if (pct >= 0.8) alertas.push(`Já usou ${(pct * 100).toFixed(0)}% do limite anual do MEI.`);

  return fechar("MEI", d, tributos, alertas);
}

// =====================================================================
// SIMPLES NACIONAL
// =====================================================================
export function anexoAplicavel(emp: Empresa, d: DadosMes, p: Parametros): AnexoSimples {
  const anexo = emp.anexo ?? (emp.atividade === "INDUSTRIA" ? "II" : emp.atividade === "SERVICO" ? "III" : "I");
  if (anexo === "V" && emp.anexoSeFatorR === "III" && d.rbt12 > 0) {
    const fatorR = d.folha12 / d.rbt12;
    if (fatorR >= p.simples.fatorRMinimo) return "III";
  }
  return anexo;
}

export function calcularSimples(emp: Empresa, d: DadosMes, p: Parametros): Apuracao {
  const alertas: string[] = [];
  const anexo = anexoAplicavel(emp, d, p);
  const tabela = p.simples.anexos[anexo];
  const efetiva = aliquotaEfetivaSimples(tabela, d.rbt12);
  const { idx } = faixaSimples(tabela, d.rbt12);
  const receita = d.receitaBruta - d.devolucoes;
  const venc = proximoMes(d.competencia, 20);

  // Segregação (Anexo I): receitas com ICMS-ST e PIS/Cofins monofásico não pagam
  // de novo essas parcelas dentro do DAS. Isso é dinheiro que muito PDV deixa na mesa.
  let reducao = 0;
  if (anexo === "I") {
    const rep = p.simples.reparticaoAnexoI[idx];
    reducao += d.receitaComST * efetiva * rep.icms;
    reducao += d.receitaMonofasica * efetiva * (rep.pis + rep.cofins);
  }
  const das = r2(Math.max(0, receita * efetiva - reducao));

  const tributos: Tributo[] = [
    {
      codigo: "DAS",
      nome: `DAS — Simples Nacional Anexo ${anexo} (faixa ${idx + 1})`,
      base: receita,
      aliquota: efetiva,
      valor: das,
      guia: "DAS",
      vencimento: venc,
      obs: reducao > 0 ? `Segregação ST/monofásico reduziu R$ ${r2(reducao).toFixed(2)}` : undefined,
    },
  ];

  if (d.salarios > 0) {
    tributos.push({
      codigo: "FGTS",
      nome: "FGTS (8%)",
      base: d.salarios,
      aliquota: p.folha.fgts,
      valor: r2(d.salarios * p.folha.fgts),
      guia: "FGTS Digital",
      vencimento: venc,
    });
  }
  // Anexo IV: CPP fica FORA do DAS
  if (anexo === "IV") {
    const baseCpp = d.salarios + d.proLabore;
    tributos.push({
      codigo: "CPP",
      nome: "INSS patronal + RAT (Anexo IV, fora do DAS)",
      base: baseCpp,
      aliquota: p.folha.inssPatronal + p.folha.rat,
      valor: r2(baseCpp * (p.folha.inssPatronal + p.folha.rat)),
      guia: "DCTFWeb",
      vencimento: venc,
    });
  }
  if (d.proLabore > 0) {
    tributos.push({
      codigo: "INSS-PL",
      nome: "INSS retido do sócio sobre pró-labore (11%)",
      base: d.proLabore,
      aliquota: p.folha.inssProLaboreRetido,
      valor: r2(d.proLabore * p.folha.inssProLaboreRetido),
      guia: "DCTFWeb",
      vencimento: venc,
      obs: "Descontado do sócio, não é custo extra da empresa",
    });
  }

  // IBS/CBS 2026: destaque opcional para o Simples (informativo)
  if (p.reforma.ano === 2026)
    tributos.push(infoReforma(receita, p, "Opcional no Simples em 2026 — sem recolhimento"));

  // Alertas de faixa/limites
  const acum12 = d.rbt12 + receita;
  if (acum12 > p.simples.sublimiteIcmsIss)
    alertas.push("Receita 12m acima de R$ 3,6 mi: ICMS/ISS passam a ser apurados FORA do DAS (sublimite).");
  if (acum12 > p.simples.limiteAnual)
    alertas.push("Receita 12m acima de R$ 4,8 mi: exclusão do Simples. Simule Presumido x Real.");
  if (idx < 5 && acum12 > tabela[idx].ate * 0.9)
    alertas.push(`Perto de mudar para a faixa ${idx + 2} do Anexo ${anexo}.`);
  if (emp.anexo === "V" && emp.anexoSeFatorR === "III" && d.rbt12 > 0) {
    const fr = d.folha12 / d.rbt12;
    alertas.push(
      `Fator R = ${(fr * 100).toFixed(1)}% (${fr >= 0.28 ? "Anexo III" : "Anexo V — aumentar pró-labore pode compensar"}).`,
    );
  }
  return fechar("SIMPLES", d, tributos, alertas);
}

// =====================================================================
// LUCRO PRESUMIDO (provisão mensal; recolhimento de IRPJ/CSLL é trimestral)
// =====================================================================
export function calcularPresumido(emp: Empresa, d: DadosMes, p: Parametros): Apuracao {
  const alertas: string[] = [];
  const pp = p.presumido;
  const receita = d.receitaBruta - d.devolucoes;
  const tipo = emp.tipoReceitaPresumido ?? (emp.atividade === "SERVICO" ? "SERVICO" : "COMERCIO");
  const presIrpj = pp.presuncaoIrpj[tipo];
  const presCsll = pp.presuncaoCsll[tipo];

  // LC 224/2025: parcela da receita do ANO que excede o limite recebe presunção x 1,10
  const usarLC224 = pp.lc224.ativo && emp.aplicarLC224 !== false;
  const excedente = (lim: number) =>
    usarLC224
      ? Math.max(0, d.receitaAcumuladaAnoAntes + receita - lim) - Math.max(0, d.receitaAcumuladaAnoAntes - lim)
      : 0;
  const excIrpj = excedente(pp.lc224.limiteAnualIrpj);
  const excCsll = excedente(pp.lc224.limiteAnualCsll);
  const baseIrpj = (receita - excIrpj) * presIrpj + excIrpj * presIrpj * (1 + pp.lc224.acrescimo);
  const baseCsll = (receita - excCsll) * presCsll + excCsll * presCsll * (1 + pp.lc224.acrescimo);

  const irpj = baseIrpj * pp.irpj;
  const adicional = Math.max(0, baseIrpj - pp.limiteAdicionalTrimestre / 3) * pp.adicionalIrpj; // R$ 20 mil/mês
  const csll = baseCsll * pp.csll;

  // PIS/Cofins cumulativos (sem crédito). Receita monofásica = alíquota zero na revenda.
  const basePisCofins = Math.max(0, receita - d.receitaMonofasica);
  const tributos: Tributo[] = [];
  if (!p.reforma.pisCofinsExtintos) {
    tributos.push(
      {
        codigo: "PIS",
        nome: "PIS cumulativo (0,65%)",
        base: basePisCofins,
        aliquota: pp.pis,
        valor: r2(basePisCofins * pp.pis),
        guia: "DARF",
        vencimento: proximoMes(d.competencia, 25),
      },
      {
        codigo: "COFINS",
        nome: "Cofins cumulativa (3%)",
        base: basePisCofins,
        aliquota: pp.cofins,
        valor: r2(basePisCofins * pp.cofins),
        guia: "DARF",
        vencimento: proximoMes(d.competencia, 25),
      },
    );
  }
  tributos.push(
    {
      codigo: "IRPJ",
      nome: `IRPJ 15% s/ presunção ${(presIrpj * 100).toFixed(1)}%`,
      base: r2(baseIrpj),
      aliquota: pp.irpj,
      valor: r2(irpj),
      guia: "DARF",
      obs: "Provisão mensal — DARF trimestral",
    },
    {
      codigo: "IRPJ-AD",
      nome: "Adicional IRPJ 10% (base > R$ 60 mil/trimestre)",
      base: r2(baseIrpj),
      aliquota: pp.adicionalIrpj,
      valor: r2(adicional),
      guia: "DARF",
    },
    {
      codigo: "CSLL",
      nome: `CSLL 9% s/ presunção ${(presCsll * 100).toFixed(0)}%`,
      base: r2(baseCsll),
      aliquota: pp.csll,
      valor: r2(csll),
      guia: "DARF",
      obs: "Provisão mensal — DARF trimestral",
    },
  );
  tributos.push(...tributosComunsRegimeNormal(emp, d, p, receita));
  if (excIrpj > 0)
    alertas.push(`LC 224/2025 aplicada sobre R$ ${r2(excIrpj).toFixed(2)} (receita do ano > R$ 5 mi).`);
  if (d.receitaAcumuladaAnoAntes + receita > 78_000_000)
    alertas.push("Receita acima de R$ 78 mi: Lucro Real obrigatório.");
  return fechar("PRESUMIDO", d, tributos, alertas);
}

// =====================================================================
// LUCRO REAL (estimativa mensal pelo balancete de suspensão/redução)
// =====================================================================
export function calcularReal(emp: Empresa, d: DadosMes, p: Parametros): Apuracao {
  const alertas: string[] = [];
  const pr = p.real;
  const receita = d.receitaBruta - d.devolucoes;
  const tributos: Tributo[] = [];
  let pisCofins = 0;

  if (!p.reforma.pisCofinsExtintos) {
    const baseDebito = Math.max(0, receita - d.receitaMonofasica);
    const baseCredito = d.compras + soma(d.despesas.filter((x) => x.geraCreditoPisCofins).map((x) => x.valor));
    const pis = Math.max(0, (baseDebito - baseCredito) * pr.pisNaoCumulativo);
    const cofins = Math.max(0, (baseDebito - baseCredito) * pr.cofinsNaoCumulativo);
    pisCofins = pis + cofins;
    tributos.push(
      {
        codigo: "PIS",
        nome: "PIS não cumulativo (1,65% débito − crédito)",
        base: r2(baseDebito - baseCredito),
        aliquota: pr.pisNaoCumulativo,
        valor: r2(pis),
        guia: "DARF",
        vencimento: proximoMes(d.competencia, 25),
      },
      {
        codigo: "COFINS",
        nome: "Cofins não cumulativa (7,6% débito − crédito)",
        base: r2(baseDebito - baseCredito),
        aliquota: pr.cofinsNaoCumulativo,
        valor: r2(cofins),
        guia: "DARF",
        vencimento: proximoMes(d.competencia, 25),
      },
    );
  }
  const comuns = tributosComunsRegimeNormal(emp, d, p, receita);
  tributos.push(...comuns);

  // Lucro antes do IR (simplificado: sem adições/exclusões do LALUR)
  const encargos = soma(
    comuns.filter((t) => ["INSS-PAT", "RAT", "TERCEIROS", "FGTS"].includes(t.codigo)).map((t) => t.valor),
  );
  const tributosSobreVenda =
    pisCofins +
    soma(
      comuns.filter((t) => ["ICMS", "ISS", "CBS", "IBS-UF", "IBS-MUN"].includes(t.codigo)).map((t) => t.valor),
    );
  const lair =
    receita -
    tributosSobreVenda -
    d.cmv -
    soma(d.despesas.map((x) => x.valor)) -
    d.salarios -
    d.proLabore -
    encargos;

  const base = Math.max(0, lair);
  const irpj = base * pr.irpj;
  const adicional = Math.max(0, base - pr.limiteAdicionalMes) * pr.adicionalIrpj;
  const csll = base * pr.csll;
  tributos.push(
    {
      codigo: "IRPJ",
      nome: "IRPJ 15% s/ lucro real",
      base: r2(base),
      aliquota: pr.irpj,
      valor: r2(irpj),
      guia: "DARF",
    },
    {
      codigo: "IRPJ-AD",
      nome: "Adicional IRPJ 10% (lucro > R$ 20 mil/mês)",
      base: r2(base),
      aliquota: pr.adicionalIrpj,
      valor: r2(adicional),
      guia: "DARF",
    },
    {
      codigo: "CSLL",
      nome: "CSLL 9% s/ lucro real",
      base: r2(base),
      aliquota: pr.csll,
      valor: r2(csll),
      guia: "DARF",
    },
  );
  if (lair < 0) alertas.push(`Prejuízo de R$ ${r2(-lair).toFixed(2)}: compensável em até 30% do lucro futuro.`);
  return fechar("REAL", d, tributos, alertas);
}

// ICMS, ISS, encargos de folha e destaque da reforma — comuns a Presumido e Real
function tributosComunsRegimeNormal(emp: Empresa, d: DadosMes, p: Parametros, receita: number): Tributo[] {
  const t: Tributo[] = [];
  const f = p.folha;
  const venc20 = proximoMes(d.competencia, 20);
  if (emp.atividade !== "SERVICO") {
    const icms = Math.max(0, (d.icmsDebitos ?? 0) - (d.icmsCreditos ?? 0));
    t.push({
      codigo: "ICMS",
      nome: `ICMS a recolher (${emp.uf}) débitos − créditos`,
      base: d.icmsDebitos ?? 0,
      aliquota: 0,
      valor: r2(icms),
      guia: "DAE-UF",
      obs: "Vencimento conforme calendário da SEFAZ",
    });
  }
  if (emp.atividade === "SERVICO" || emp.atividade === "MISTO") {
    const aliq = emp.aliquotaIss ?? 0.05;
    t.push({
      codigo: "ISS",
      nome: `ISS (${(aliq * 100).toFixed(0)}%)`,
      base: receita,
      aliquota: aliq,
      valor: r2(receita * aliq),
      guia: "GUIA-MUNICIPAL",
    });
  }
  const basePat = d.salarios + d.proLabore;
  if (basePat > 0) {
    t.push({
      codigo: "INSS-PAT",
      nome: "INSS patronal (20%)",
      base: basePat,
      aliquota: f.inssPatronal,
      valor: r2(basePat * f.inssPatronal),
      guia: "DCTFWeb",
      vencimento: venc20,
    });
  }
  if (d.salarios > 0) {
    t.push(
      {
        codigo: "RAT",
        nome: "RAT/SAT × FAP",
        base: d.salarios,
        aliquota: f.rat,
        valor: r2(d.salarios * f.rat),
        guia: "DCTFWeb",
        vencimento: venc20,
      },
      {
        codigo: "TERCEIROS",
        nome: "Terceiros (Sistema S, Incra, Sal.-Educação)",
        base: d.salarios,
        aliquota: f.terceiros,
        valor: r2(d.salarios * f.terceiros),
        guia: "DCTFWeb",
        vencimento: venc20,
      },
      {
        codigo: "FGTS",
        nome: "FGTS (8%)",
        base: d.salarios,
        aliquota: f.fgts,
        valor: r2(d.salarios * f.fgts),
        guia: "FGTS Digital",
        vencimento: venc20,
      },
    );
  }
  if (p.reforma.ano === 2026)
    t.push(infoReforma(receita, p, "Destaque obrigatório em NF-e/NFC-e; dispensado de recolher"));
  else t.push(...reformaEfetiva(receita, d, p));
  return t;
}

// =====================================================================
// REFORMA TRIBUTÁRIA — IBS/CBS
// =====================================================================
function infoReforma(receita: number, p: Parametros, obs: string): Tributo {
  const aliq = p.reforma.cbs + p.reforma.ibsUf + p.reforma.ibsMun;
  return {
    codigo: "IBS/CBS-TESTE",
    nome: `CBS ${(p.reforma.cbs * 100).toFixed(1).replace(".", ",")}% + IBS ${((p.reforma.ibsUf + p.reforma.ibsMun) * 100).toFixed(1).replace(".", ",")}% (ano-teste)`,
    base: receita,
    aliquota: aliq,
    valor: r2(receita * aliq),
    guia: "INFORMATIVO",
    obs,
  };
}

// 2027+: CBS débito − crédito (não cumulativo pleno: crédito sobre compras e despesas com tributo destacado)
function reformaEfetiva(receita: number, d: DadosMes, p: Parametros): Tributo[] {
  const creditos = d.compras + soma(d.despesas.map((x) => x.valor)); // aquisições com IBS/CBS destacado
  const r = p.reforma;
  const mk = (codigo: string, nome: string, aliq: number): Tributo => ({
    codigo,
    nome,
    base: receita,
    aliquota: aliq,
    valor: r2(Math.max(0, receita * aliq - creditos * aliq)),
    guia: "DARF",
    obs: "Débito − crédito (créditos dependem de o fornecedor destacar o tributo)",
  });
  return [
    mk("CBS", "CBS", r.cbs),
    mk("IBS-UF", "IBS estadual", r.ibsUf),
    mk("IBS-MUN", "IBS municipal", r.ibsMun),
  ];
}

/** Cálculo por ITEM para preencher o grupo IBS/CBS da NF-e/NFC-e (grupo UB). */
export interface ItemVenda {
  valorItem: number;
  desconto: number;
  icms: number;
  pis: number;
  cofins: number;
  iss?: number;
  cstIbsCbs: string;
  cClassTrib: string;
  reducaoAliquota?: number; // ex.: 0,6 = redução de 60%
}
export function calcularIbsCbsItem(item: ItemVenda, p: Parametros) {
  // vBC: valor da operação sem ICMS, ISS, PIS e Cofins (conferir NT 2025.002 vigente)
  const vBC = r2(item.valorItem - item.desconto - item.icms - item.pis - item.cofins - (item.iss ?? 0));
  const isento = ["400", "410", "510", "550"].includes(item.cstIbsCbs);
  const red = item.reducaoAliquota ?? 0;
  const aliq = (a: number) => (isento ? 0 : a * (1 - red));
  return {
    CST: item.cstIbsCbs,
    cClassTrib: item.cClassTrib,
    vBC,
    pIBSUF: aliq(p.reforma.ibsUf),
    vIBSUF: r2(vBC * aliq(p.reforma.ibsUf)),
    pIBSMun: aliq(p.reforma.ibsMun),
    vIBSMun: r2(vBC * aliq(p.reforma.ibsMun)),
    pCBS: aliq(p.reforma.cbs),
    vCBS: r2(vBC * aliq(p.reforma.cbs)),
  };
}

// =====================================================================
// DRE + LUCRO + DISTRIBUIÇÃO AOS SÓCIOS
// =====================================================================
export interface DRE {
  receitaBruta: number;
  deducoes: number;
  receitaLiquida: number;
  cmv: number;
  lucroBruto: number;
  despesasOperacionais: number;
  folhaEncargos: number;
  lucroAntesIR: number;
  irpjCsll: number;
  lucroLiquido: number;
  margemLiquida: number;
}

export function montarDRE(d: DadosMes, ap: Apuracao): DRE {
  const pagos = ap.tributos.filter((t) => t.guia !== "INFORMATIVO" && t.codigo !== "INSS-PL");
  const sobreVenda = [
    "DAS",
    "DAS-MEI-INSS",
    "DAS-MEI-ICMS",
    "DAS-MEI-ISS",
    "PIS",
    "COFINS",
    "ICMS",
    "ISS",
    "CBS",
    "IBS-UF",
    "IBS-MUN",
  ];
  const sobreLucro = ["IRPJ", "IRPJ-AD", "CSLL"];
  const deducoes = d.devolucoes + soma(pagos.filter((t) => sobreVenda.includes(t.codigo)).map((t) => t.valor));
  const folhaEnc =
    d.salarios +
    d.proLabore +
    soma(
      pagos.filter((t) => !sobreVenda.includes(t.codigo) && !sobreLucro.includes(t.codigo)).map((t) => t.valor),
    );
  const receitaLiquida = d.receitaBruta - deducoes;
  const lucroBruto = receitaLiquida - d.cmv;
  const despesas = soma(d.despesas.map((x) => x.valor));
  const lair = lucroBruto - despesas - folhaEnc;
  const irpjCsll = soma(pagos.filter((t) => sobreLucro.includes(t.codigo)).map((t) => t.valor));
  const ll = lair - irpjCsll;
  return {
    receitaBruta: r2(d.receitaBruta),
    deducoes: r2(deducoes),
    receitaLiquida: r2(receitaLiquida),
    cmv: r2(d.cmv),
    lucroBruto: r2(lucroBruto),
    despesasOperacionais: r2(despesas),
    folhaEncargos: r2(folhaEnc),
    lucroAntesIR: r2(lair),
    irpjCsll: r2(irpjCsll),
    lucroLiquido: r2(ll),
    margemLiquida: d.receitaBruta ? ll / d.receitaBruta : 0,
  };
}

/** Quanto pode sair para os sócios SEM imposto na PJ e quanto do restante é retido na fonte (Lei 15.270). */
export function planejarDistribuicao(
  emp: Empresa,
  d: DadosMes,
  ap: Apuracao,
  dre: DRE,
  p: Parametros,
  percentualDistribuir = 1, // 1 = 100% do lucro; 0 = tudo reinvestido
) {
  const receita = d.receitaBruta - d.devolucoes;
  const pres = emp.tipoReceitaPresumido ?? (emp.atividade === "SERVICO" ? "SERVICO" : "COMERCIO");
  const presIrpj = p.presumido.presuncaoIrpj[pres];
  const val = (c: string) => soma(ap.tributos.filter((t) => t.codigo === c).map((t) => t.valor));

  // Limite isento sem escrituração contábil completa
  let limiteSemContabilidade: number;
  switch (emp.regime) {
    case "MEI":
      limiteSemContabilidade = receita * presIrpj;
      break;
    case "SIMPLES": {
      const parcelaIrpjNoDas = val("DAS") * 0.055; // ~5,5% do DAS é IRPJ (Anexo I faixas 1-5; varie por anexo)
      limiteSemContabilidade = receita * presIrpj - parcelaIrpjNoDas;
      break;
    }
    case "PRESUMIDO":
      limiteSemContabilidade =
        soma(ap.tributos.filter((t) => t.codigo === "IRPJ").map((t) => t.base)) -
        val("IRPJ") -
        val("IRPJ-AD") -
        val("CSLL") -
        val("PIS") -
        val("COFINS");
      break;
    default:
      limiteSemContabilidade = dre.lucroLiquido;
  }
  const lucroDistribuivel = Math.max(
    0,
    emp.escrituracaoContabil ? dre.lucroLiquido : Math.min(dre.lucroLiquido, limiteSemContabilidade),
  );
  const totalDistribuir = lucroDistribuivel * percentualDistribuir;
  const reinvestir = Math.max(0, dre.lucroLiquido) - totalDistribuir;

  const porSocio = emp.socios.map((s) => {
    const bruto = totalDistribuir * s.participacao;
    // Lei 15.270/2025: > R$ 50 mil no mês, mesma PJ → mesma PF ⇒ 10% sobre o TOTAL
    const irrf = bruto > p.dividendos.limiteMensalPorSocio ? bruto * p.dividendos.aliquotaIrrf : 0;
    return {
      nome: s.nome,
      bruto: r2(bruto),
      irrf: r2(irrf),
      liquido: r2(bruto - irrf),
      dica:
        irrf > 0
          ? "Retenção na fonte é antecipação: o ajuste é no IRPF anual (IRPFM acima de R$ 600 mil/ano)."
          : undefined,
    };
  });
  return {
    lucroLiquido: dre.lucroLiquido,
    lucroDistribuivel: r2(lucroDistribuivel),
    limiteSemContabilidade: r2(limiteSemContabilidade),
    totalDistribuir: r2(totalDistribuir),
    reinvestir: r2(reinvestir),
    porSocio,
    aviso:
      !emp.escrituracaoContabil && dre.lucroLiquido > limiteSemContabilidade
        ? "Lucro real maior que o limite presumido: com escrituração contábil completa dá para distribuir tudo isento na PJ."
        : undefined,
  };
}

// =====================================================================
// COMPARADOR DE REGIMES (projeção anual a partir do mês atual × 12)
// =====================================================================
export function compararRegimes(emp: Empresa, d: DadosMes, p: Parametros) {
  const elegiveis: Regime[] = [];
  const anual = (d.receitaBruta - d.devolucoes) * 12;
  if (anual <= p.mei.limiteAnual && emp.socios.length <= 1) elegiveis.push("MEI");
  if (anual <= p.simples.limiteAnual) elegiveis.push("SIMPLES");
  if (anual <= 78_000_000) elegiveis.push("PRESUMIDO");
  elegiveis.push("REAL");
  return elegiveis
    .map((regime) => {
      const ap = apurar({ ...emp, regime }, d, p);
      return {
        regime,
        tributosMes: ap.totalTributos,
        tributosAno: r2(ap.totalTributos * 12),
        carga: ap.cargaEfetiva,
      };
    })
    .sort((a, b) => a.tributosMes - b.tributosMes);
}

// =====================================================================
// Orquestrador
// =====================================================================
export function apurar(
  emp: Empresa,
  d: DadosMes,
  p: Parametros = parametrosPara(d.competencia + "-01"),
): Apuracao {
  switch (emp.regime) {
    case "MEI":
      return calcularMEI(emp, d, p);
    case "SIMPLES":
      return calcularSimples(emp, d, p);
    case "PRESUMIDO":
      return calcularPresumido(emp, d, p);
    case "REAL":
      return calcularReal(emp, d, p);
  }
}

function fechar(regime: Regime, d: DadosMes, tributos: Tributo[], alertas: string[]): Apuracao {
  const total = r2(
    soma(tributos.filter((t) => t.guia !== "INFORMATIVO" && t.codigo !== "INSS-PL").map((t) => t.valor)),
  );
  return {
    regime,
    competencia: d.competencia,
    tributos,
    totalTributos: total,
    cargaEfetiva: d.receitaBruta ? total / d.receitaBruta : 0,
    alertas,
  };
}
