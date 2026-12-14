// =====================================================================
// parametros.ts — Tabelas fiscais versionadas por vigência
// Fonte: LC 123/2006 (LC 155/2016), LC 214/2025, LC 224/2025,
//        Lei 15.270/2025, Decreto 12.797/2025, Res. CGSN 186/2026.
// Atualizado em 31/10/2026. NUNCA deixe estes números "hardcoded" na UI:
// salve no banco (tabela parametros_fiscais) e carregue pela data da apuração.
// =====================================================================

export type Regime = "MEI" | "SIMPLES" | "PRESUMIDO" | "REAL";
export type AnexoSimples = "I" | "II" | "III" | "IV" | "V";
export type Atividade = "COMERCIO" | "INDUSTRIA" | "SERVICO" | "MISTO";

export interface FaixaSimples {
  ate: number;
  aliquota: number;
  deduzir: number;
}

export interface Parametros {
  vigenciaInicio: string; // ISO date
  salarioMinimo: number;
  mei: {
    limiteAnual: number; // R$ 81.000 em 2026 (PLP 186/2026: 110k em 2027, 140k em 2028 — aguardando sanção)
    toleranciaExcesso: number; // até 20% acima: paga DAS sobre o excesso e desenquadra no ano seguinte
    inssPctSalMin: number; // 5%
    icmsFixo: number; // R$ 1,00 comércio/indústria
    issFixo: number; // R$ 5,00 serviços
    cppEmpregadoPct: number; // 3% sobre salário do empregado
    maxEmpregados: number; // 1 (PLP 186/2026 prevê 2)
  };
  simples: {
    limiteAnual: number; // 4.800.000
    sublimiteIcmsIss: number; // 3.600.000 — acima disso ICMS/ISS saem do DAS
    fatorRMinimo: number; // 0,28
    anexos: Record<AnexoSimples, FaixaSimples[]>;
    // repartição % do Anexo I por faixa (para segregar ICMS-ST e PIS/Cofins monofásico)
    reparticaoAnexoI: { irpj: number; csll: number; cofins: number; pis: number; cpp: number; icms: number }[];
  };
  presumido: {
    presuncaoIrpj: Record<string, number>; // por tipo de receita
    presuncaoCsll: Record<string, number>;
    irpj: number;
    adicionalIrpj: number;
    limiteAdicionalTrimestre: number;
    csll: number;
    pis: number;
    cofins: number;
    lc224: { ativo: boolean; limiteAnualIrpj: number; limiteAnualCsll: number; acrescimo: number };
  };
  real: {
    irpj: number;
    adicionalIrpj: number;
    limiteAdicionalMes: number;
    csll: number;
    pisNaoCumulativo: number;
    cofinsNaoCumulativo: number;
  };
  folha: {
    fgts: number;
    inssPatronal: number;
    rat: number;
    terceiros: number;
    inssProLaboreRetido: number; // 11% do sócio
    provisao13: number;
    provisaoFerias: number; // 1/12 e (1/12 + 1/3 de 1/12)
  };
  reforma: {
    ano: number;
    cbs: number;
    ibsUf: number;
    ibsMun: number;
    recolhimentoEfetivo: boolean; // 2026: false (dispensado se cumprir obrigações acessórias)
    simplesDestaqueObrigatorio: boolean;
    pisCofinsExtintos: boolean;
  };
  dividendos: {
    limiteMensalPorSocio: number; // 50.000 por PJ pagadora / PF
    aliquotaIrrf: number; // 10% sobre o TOTAL do mês quando passa o limite
    irpfmPiso: number; // 600.000/ano
    irpfmTeto: number; // 1.200.000/ano
  };
}

const FAIXAS = [180_000, 360_000, 720_000, 1_800_000, 3_600_000, 4_800_000];
const mk = (al: number[], pd: number[]): FaixaSimples[] =>
  FAIXAS.map((ate, i) => ({ ate, aliquota: al[i] / 100, deduzir: pd[i] }));

export const PARAMETROS_2026: Parametros = {
  vigenciaInicio: "2026-01-01",
  salarioMinimo: 1621,
  mei: {
    limiteAnual: 81_000,
    toleranciaExcesso: 0.2,
    inssPctSalMin: 0.05,
    icmsFixo: 1,
    issFixo: 5,
    cppEmpregadoPct: 0.03,
    maxEmpregados: 1,
  },
  simples: {
    limiteAnual: 4_800_000,
    sublimiteIcmsIss: 3_600_000,
    fatorRMinimo: 0.28,
    anexos: {
      I: mk([4, 7.3, 9.5, 10.7, 14.3, 19], [0, 5940, 13860, 22500, 87300, 378000]),
      II: mk([4.5, 7.8, 10, 11.2, 14.7, 30], [0, 5940, 13860, 22500, 85500, 720000]),
      III: mk([6, 11.2, 13.5, 16, 21, 33], [0, 9360, 17640, 35640, 125640, 648000]),
      IV: mk([4.5, 9, 10.2, 14, 22, 33], [0, 8100, 12420, 39780, 183780, 828000]),
      V: mk([15.5, 18, 19.5, 20.5, 23, 30.5], [0, 4500, 9900, 17100, 62100, 540000]),
    },
    reparticaoAnexoI: [
      { irpj: 0.055, csll: 0.035, cofins: 0.1274, pis: 0.0276, cpp: 0.415, icms: 0.34 },
      { irpj: 0.055, csll: 0.035, cofins: 0.1274, pis: 0.0276, cpp: 0.415, icms: 0.34 },
      { irpj: 0.055, csll: 0.035, cofins: 0.1274, pis: 0.0276, cpp: 0.42, icms: 0.335 },
      { irpj: 0.055, csll: 0.035, cofins: 0.1274, pis: 0.0276, cpp: 0.42, icms: 0.335 },
      { irpj: 0.055, csll: 0.035, cofins: 0.1274, pis: 0.0276, cpp: 0.42, icms: 0.335 },
      { irpj: 0.135, csll: 0.1, cofins: 0.2827, pis: 0.0613, cpp: 0.421, icms: 0 },
    ],
  },
  presumido: {
    presuncaoIrpj: {
      COMERCIO: 0.08,
      INDUSTRIA: 0.08,
      SERVICO: 0.32,
      TRANSPORTE_CARGA: 0.08,
      TRANSPORTE_PASSAGEIRO: 0.16,
      COMBUSTIVEL: 0.016,
      SERVICO_HOSPITALAR: 0.08,
    },
    presuncaoCsll: {
      COMERCIO: 0.12,
      INDUSTRIA: 0.12,
      SERVICO: 0.32,
      TRANSPORTE_CARGA: 0.12,
      TRANSPORTE_PASSAGEIRO: 0.12,
      COMBUSTIVEL: 0.12,
      SERVICO_HOSPITALAR: 0.12,
    },
    irpj: 0.15,
    adicionalIrpj: 0.1,
    limiteAdicionalTrimestre: 60_000,
    csll: 0.09,
    pis: 0.0065,
    cofins: 0.03,
    // LC 224/2025: +10% nos percentuais de presunção sobre a receita que exceder R$ 5 mi/ano.
    // CSLL só a partir do 2º trimestre de 2026 (noventena) → limite proporcional R$ 3,75 mi.
    // Há decisões (TRF3, ago/2026) afastando o acréscimo: deixe como flag por empresa.
    lc224: { ativo: true, limiteAnualIrpj: 5_000_000, limiteAnualCsll: 3_750_000, acrescimo: 0.1 },
  },
  real: {
    irpj: 0.15,
    adicionalIrpj: 0.1,
    limiteAdicionalMes: 20_000,
    csll: 0.09,
    pisNaoCumulativo: 0.0165,
    cofinsNaoCumulativo: 0.076,
  },
  folha: {
    fgts: 0.08,
    inssPatronal: 0.2,
    rat: 0.02,
    terceiros: 0.058,
    inssProLaboreRetido: 0.11,
    provisao13: 1 / 12,
    provisaoFerias: (1 / 12) * (4 / 3),
  },
  reforma: {
    ano: 2026,
    cbs: 0.009,
    ibsUf: 0.001,
    ibsMun: 0,
    recolhimentoEfetivo: false,
    simplesDestaqueObrigatorio: false,
    pisCofinsExtintos: false,
  },
  dividendos: { limiteMensalPorSocio: 50_000, aliquotaIrrf: 0.1, irpfmPiso: 600_000, irpfmTeto: 1_200_000 },
};

// 2027 — PROJEÇÃO. CBS de referência calculada pelo TCU em 11,3% (Acórdão 2933/2026),
// pendente de resolução do Senado. Em 2027/2028 a CBS cobrada = referência − 0,1 p.p.
export const PARAMETROS_2027_PROJECAO: Parametros = {
  ...PARAMETROS_2026,
  vigenciaInicio: "2027-01-01",
  mei: { ...PARAMETROS_2026.mei, limiteAnual: 110_000, maxEmpregados: 2 }, // se PLP 186/2026 for sancionado
  reforma: {
    ano: 2027,
    cbs: 0.113 - 0.001,
    ibsUf: 0.0005,
    ibsMun: 0.0005,
    recolhimentoEfetivo: true,
    simplesDestaqueObrigatorio: true,
    pisCofinsExtintos: true,
  },
};

export function parametrosPara(dataISO: string): Parametros {
  return dataISO >= "2027-01-01" ? PARAMETROS_2027_PROJECAO : PARAMETROS_2026;
}
