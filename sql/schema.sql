-- =====================================================================
-- schema.sql — Módulo fiscal do PDV (PostgreSQL / Supabase)
-- =====================================================================

-- ---------- Empresa e estabelecimentos (multi-loja) ----------
create table empresas (
  id              uuid primary key default gen_random_uuid(),
  cnpj_raiz       char(8) not null unique,           -- 8 primeiros dígitos: agrupa matriz + filiais
  razao_social    text not null,
  regime          text not null check (regime in ('MEI','SIMPLES','PRESUMIDO','REAL')),
  crt             smallint not null check (crt in (1,2,3,4)), -- 1 Simples, 2 Simples excesso sublimite, 3 Normal, 4 MEI
  atividade       text not null check (atividade in ('COMERCIO','INDUSTRIA','SERVICO','MISTO')),
  anexo_simples   text check (anexo_simples in ('I','II','III','IV','V')),
  anexo_fator_r   text check (anexo_fator_r in ('III')),     -- se atividade do Anexo V pode ir p/ III
  tipo_receita_presumido text default 'COMERCIO',
  escrituracao_contabil boolean not null default false,
  aplicar_lc224   boolean not null default true,              -- false se houver liminar
  opcao_ibs_cbs_regular boolean not null default false,       -- Simples "híbrido" (Res. CGSN 186/2026)
  created_at      timestamptz default now()
);

create table estabelecimentos (
  id          uuid primary key default gen_random_uuid(),
  empresa_id  uuid not null references empresas(id) on delete cascade,
  cnpj        char(14) not null unique,
  uf          char(2) not null,
  cod_municipio_ibge char(7) not null,                        -- necessário p/ IBS municipal e ISS
  inscricao_estadual text,
  inscricao_municipal text,
  aliquota_iss numeric(5,4),
  serie_nfce  int, csc_id text, csc_token text                -- guardar o token cifrado (Vault)
);

create table socios (
  id           uuid primary key default gen_random_uuid(),
  empresa_id   uuid not null references empresas(id) on delete cascade,
  nome         text not null,
  cpf          char(11) not null,
  participacao numeric(7,6) not null check (participacao > 0 and participacao <= 1),
  pro_labore_mensal numeric(14,2) default 0
);

-- ---------- Cadastro fiscal do produto (é daqui que sai o imposto certo) ----------
create table produtos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  descricao     text not null,
  gtin          varchar(14),
  ncm           char(8) not null,               -- Nomenclatura Comum do Mercosul
  cest          char(7),                        -- obrigatório se o item estiver sujeito a ST
  origem        smallint not null default 0 check (origem between 0 and 8),
  unidade       varchar(6) not null default 'UN',
  cfop_saida    char(4) not null default '5102',
  cst_icms      char(2),                        -- regime normal (CRT 3)
  csosn         char(3),                        -- Simples/MEI (CRT 1,2,4)
  aliquota_icms numeric(5,4),
  icms_st       boolean not null default false, -- já recolhido por ST na entrada?
  cst_pis_cofins char(2) not null default '01',
  monofasico    boolean not null default false, -- PIS/Cofins concentrado no fabricante (CST 04)
  cst_ibs_cbs   char(3) not null default '000',
  cclasstrib    char(6) not null default '000001',
  reducao_ibs_cbs numeric(5,4) default 0,       -- 0,30 / 0,40 / 0,60 / 1 (alíquota zero)
  imposto_seletivo boolean default false,       -- bebidas alcoólicas, açucaradas, tabaco… (2027+)
  custo_medio   numeric(14,4) not null default 0,
  preco_venda   numeric(14,2) not null,
  check (cst_icms is not null or csosn is not null)
);

-- ---------- Vendas (o PDV já grava) ----------
create table vendas (
  id                uuid primary key default gen_random_uuid(),
  estabelecimento_id uuid not null references estabelecimentos(id),
  emitida_em        timestamptz not null default now(),
  modelo            smallint not null default 65,  -- 65 NFC-e, 55 NF-e
  chave_acesso      char(44),
  status            text not null default 'AUTORIZADA' check (status in ('AUTORIZADA','CANCELADA','DENEGADA','CONTINGENCIA')),
  valor_total       numeric(14,2) not null,
  forma_pagamento   text,                          -- tPag: 01 dinheiro, 03 crédito, 04 débito, 17 PIX…
  taxa_adquirente   numeric(14,2) default 0
);

create table venda_itens (
  id          bigserial primary key,
  venda_id    uuid not null references vendas(id) on delete cascade,
  produto_id  uuid not null references produtos(id),
  quantidade  numeric(14,4) not null,
  valor_unit  numeric(14,4) not null,
  desconto    numeric(14,2) not null default 0,
  custo_unit  numeric(14,4) not null,              -- congela o custo médio NO MOMENTO da venda (CMV)
  cfop char(4) not null, cst_icms char(2), csosn char(3),
  v_icms numeric(14,2) default 0, v_pis numeric(14,2) default 0, v_cofins numeric(14,2) default 0,
  cst_ibs_cbs char(3) not null, cclasstrib char(6) not null,
  v_bc_ibs_cbs numeric(14,2) default 0, v_cbs numeric(14,2) default 0,
  v_ibs_uf numeric(14,2) default 0, v_ibs_mun numeric(14,2) default 0
);

-- ---------- Compras de fornecedor ----------
create table compras (
  id            uuid primary key default gen_random_uuid(),
  estabelecimento_id uuid not null references estabelecimentos(id),
  fornecedor_cnpj char(14),
  chave_nfe     char(44) unique,                  -- importar o XML preenche tudo abaixo
  entrada_em    date not null,
  valor_total   numeric(14,2) not null,
  v_icms_credito numeric(14,2) default 0,
  v_pis_credito  numeric(14,2) default 0,
  v_cofins_credito numeric(14,2) default 0,
  v_cbs_credito  numeric(14,2) default 0,
  v_ibs_credito  numeric(14,2) default 0
);

-- ---------- Despesas lançadas pelo usuário ----------
create table despesas (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  estabelecimento_id uuid references estabelecimentos(id),
  competencia   char(7) not null,                 -- '2026-10'
  categoria     text not null check (categoria in ('ALUGUEL','ENERGIA','AGUA','INTERNET','MARKETING',
                  'TAXA_CARTAO','CONTADOR','SOFTWARE','MANUTENCAO','FRETE','OUTRAS')),
  descricao     text,
  valor         numeric(14,2) not null,
  fornecedor_pj boolean default true,             -- aluguel de PF não gera crédito
  gera_credito_pis_cofins boolean default false,
  recorrente    boolean default false             -- copia automaticamente p/ o mês seguinte
);

create table folha_mensal (
  empresa_id     uuid references empresas(id) on delete cascade,
  competencia    char(7),
  salarios       numeric(14,2) not null default 0,
  qtd_funcionarios int not null default 0,
  pro_labore     numeric(14,2) not null default 0,
  primary key (empresa_id, competencia)
);

-- ---------- Parâmetros versionados (alíquotas mudam todo ano) ----------
create table parametros_fiscais (
  vigencia_inicio date primary key,
  dados jsonb not null,                           -- o objeto Parametros do motor
  fonte text not null                             -- ex.: 'LC 214/2025 art. 346; Acórdão TCU 2933/2026'
);

-- ---------- Resultado das apurações e da distribuição ----------
create table apuracoes (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  competencia   char(7) not null,
  regime        text not null,
  tributos      jsonb not null,                   -- array Tributo[]
  total         numeric(14,2) not null,
  carga_efetiva numeric(7,6) not null,
  dre           jsonb not null,
  alertas       text[] default '{}',
  parametros_vigencia date references parametros_fiscais(vigencia_inicio),
  fechada       boolean default false,            -- fechou o mês: congela números
  created_at    timestamptz default now(),
  unique (empresa_id, competencia)
);

create table distribuicoes_lucro (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references empresas(id) on delete cascade,
  socio_id      uuid not null references socios(id),
  competencia   char(7) not null,
  valor_bruto   numeric(14,2) not null,
  irrf          numeric(14,2) not null default 0,  -- Lei 15.270/2025
  valor_liquido numeric(14,2) not null,
  destino       text not null default 'DISTRIBUIDO' check (destino in ('DISTRIBUIDO','REINVESTIDO')),
  pago_em       date
);

-- ---------- View: dados do mês que alimentam o motor ----------
create or replace view vw_fechamento_mensal as
select
  e.id as empresa_id,
  to_char(v.emitida_em at time zone 'America/Sao_Paulo', 'YYYY-MM') as competencia,
  sum(i.quantidade * i.valor_unit - i.desconto)                                  as receita_bruta,
  sum(i.quantidade * i.custo_unit)                                               as cmv,
  sum(case when p.icms_st then i.quantidade * i.valor_unit - i.desconto end)     as receita_com_st,
  sum(case when p.monofasico then i.quantidade * i.valor_unit - i.desconto end)  as receita_monofasica,
  sum(i.v_icms)                                                                  as icms_debitos,
  sum(i.v_cbs) as cbs_destacada, sum(i.v_ibs_uf + i.v_ibs_mun) as ibs_destacado
from vendas v
join venda_itens i      on i.venda_id = v.id
join produtos p         on p.id = i.produto_id
join estabelecimentos s on s.id = v.estabelecimento_id
join empresas e         on e.id = s.empresa_id
where v.status = 'AUTORIZADA'
group by 1, 2;

-- RBT12: receita dos 12 meses ANTERIORES somando todas as filiais do CNPJ raiz
create or replace function rbt12(p_empresa uuid, p_competencia char(7))
returns numeric language sql stable as $$
  select coalesce(sum(receita_bruta), 0)
  from vw_fechamento_mensal
  where empresa_id = p_empresa
    and competencia >= to_char((p_competencia || '-01')::date - interval '12 months', 'YYYY-MM')
    and competencia <  p_competencia
$$;

-- RLS (Supabase): cada usuário só enxerga as empresas a que pertence
alter table empresas enable row level security;
alter table apuracoes enable row level security;
-- create policy ... using (empresa_id in (select empresa_id from membros where user_id = auth.uid()));
