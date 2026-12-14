<div align="center">

# 🧾 Módulo Fiscal PDV — Motor Tributário Brasileiro & Schema SQL

**Engine de apuração tributária em TypeScript puro (zero dependências externas) + modelagem PostgreSQL/Supabase multi-loja para varejo brasileiro: MEI, Simples Nacional, Lucro Presumido, Lucro Real, Reforma Tributária (IBS/CBS), DRE automática e comparador de regimes.**

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-Zero_Dependencies-F59E0B?style=for-the-badge&logo=typescript&logoColor=white&labelColor=090806" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL_%2F_Supabase-Multi--Store_Schema-D97706?style=for-the-badge&logo=postgresql&logoColor=white&labelColor=090806" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Node.js-22%2B_Native_TS-10B981?style=for-the-badge&logo=nodedotjs&logoColor=white&labelColor=090806" alt="Node 22+" />
  <img src="https://img.shields.io/badge/Reforma_Tribut%C3%A1ria-IBS_%2F_CBS_(LC_214)-FBBF24?style=for-the-badge&labelColor=090806" alt="Reforma Tributária" />
  <img src="https://img.shields.io/badge/License-MIT-78350F?style=for-the-badge&labelColor=090806" alt="MIT License" />
</p>

</div>

---

## 🎯 Objetivo

Calcular impostos corretamente no varejo brasileiro exige lidar com tabelas versionadas por vigência, segregação de receitas (ICMS-ST e PIS/COFINS monofásico), sublimites, Fator R e a transição da **Reforma Tributária (IBS/CBS)**.

Este módulo isola toda a inteligência fiscal em um motor **determinístico, auditável e sem dependências**, acompanhado de um schema **PostgreSQL/Supabase** pronto para integração em sistemas de PDV e ERP.

---

## ⚙️ Capacidades do Motor (`src/motor.ts` & `src/parametros.ts`)

| Recurso | Detalhes Técnicos |
|---|---|
| **📊 4 Regimes Tributários** | **MEI**, **Simples Nacional** (Anexos I a V, RBT12, Fator R >= 28%, sublimite ICMS/ISS R$ 3,6M), **Lucro Presumido** (incluindo LC 224/2025) e **Lucro Real** (PIS/COFINS não-cumulativo com créditos). |
| **🔀 Segregação de Receitas** | Segregação automática de vendas com **ICMS-ST** e **PIS/COFINS monofásico** (CST 04) usando a repartição oficial do Anexo I por faixa, evitando bitributação no DAS. |
| **🏛️ Reforma Tributária (LC 214/2025)** | Suporte a cálculo de **IBS/CBS** por item (`calcularIbsCbsItem`), vigências versionadas (`PARAMETROS_2026`, `PARAMETROS_2027_PROJECAO`) e opção de Simples híbrido (Res. CGSN 186/2026). |
| **📈 DRE & Planejamento Societário** | Montagem de **DRE gerencial/contábil** (`montarDRE`), **comparador entre regimes** (`compararRegimes`) e **planejamento de distribuição de lucros** (`planejarDistribuicao`). |
| **🗄️ Schema Multi-Loja (`sql/schema.sql`)** | Tabelas normalizadas para `empresas`, `estabelecimentos`, `socios`, cadastro fiscal completo de `produtos` (NCM, CEST, CFOP, CST/CSOSN, IBS/CBS) e `parametros_fiscais` versionados no banco. |

---

## 🗂️ Estrutura do Repositório

```text
├── src/
│   ├── parametros.ts   # Tabelas fiscais versionadas por vigência (2026 e projeção 2027)
│   ├── motor.ts        # Engine completa: apurar, montarDRE, compararRegimes, planejarDistribuicao, calcularIbsCbsItem
│   └── exemplo.ts      # Simulação executável completa (loja de varejo em GO)
├── sql/
│   └── schema.sql      # DDL PostgreSQL/Supabase multi-loja e cadastro fiscal de produtos
└── package.json
```

---

## ⚡ Como Executar a Simulação (Node 22.18+)

Não requer `npm install` — o Node 22.18+ executa TypeScript diretamente:

```bash
node src/exemplo.ts
```

### Exemplo de Saída Real

```text
=== SIMPLES 2026-10 ===
DAS            DAS — Simples Nacional Anexo I (faixa 4)                      R$ 9.588,11  DAS  · Segregação ST/monofásico reduziu R$ 1040.43
FGTS           FGTS (8%)                                                       R$ 720,00  FGTS Digital
INSS-PL        INSS retido do sócio sobre pró-labore (11%)                     R$ 356,62  DCTFWeb  · Descontado do sócio, não é custo extra da empresa
IBS/CBS-TESTE  CBS 0,9% + IBS 0,1% (ano-teste)                               R$ 1.185,00  INFORMATIVO  · Opcional no Simples em 2026 — sem recolhimento
TOTAL R$ 10.308,11  | carga 8.59%

DRE {
  receitaBruta: 120000,
  deducoes: 11088.11,
  receitaLiquida: 108911.89,
  cmv: 66000,
  lucroBruto: 42911.89,
  despesasOperacionais: 13250,
  folhaEncargos: 12962,
  lucroAntesIR: 16699.89,
  irpjCsll: 0,
  lucroLiquido: 16699.89,
  margemLiquida: 0.13916575
}

Distribuição {
  "lucroLiquido": 16699.89,
  "lucroDistribuivel": 8952.65,
  "limiteSemContabilidade": 8952.65,
  "totalDistribuir": 8952.65,
  "reinvestir": 7747.24,
  "porSocio": [
    {
      "nome": "Sócio A",
      "bruto": 5371.59,
      "irrf": 0,
      "liquido": 5371.59
    },
    {
      "nome": "Sócio B",
      "bruto": 3581.06,
      "irrf": 0,
```

---

## 📄 Licença

Distribuído sob a licença **MIT**. Veja [`LICENSE`](./LICENSE) para mais detalhes.
