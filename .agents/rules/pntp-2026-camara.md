---
trigger: always_on
description: Requisitos obrigatórios da Cartilha PNTP 2026 (Atricon) para o Portal da Transparência exclusivo da Câmara Municipal
---

# Regras PNTP 2026 — Portal da Transparência Exclusivo da Câmara Municipal

Base normativa: **Cartilha PNTP 2026 (4ª Edição, Ciclo 2026 — Atricon / TCE-MT / TCU)**.
Meta do produto: **Selo Diamante (95%–100% + 100% dos 7 Critérios Essenciais)**.

## 1. Os 7 Critérios Essenciais da Câmara (Bloquear qualquer falha!)
Falhar **1 único Essencial** impede qualquer selo (Prata/Ouro/Diamante):
1. `1.1` Sítio oficial e portal da transparência próprios e acessíveis sem login.
2. `1.2` Acesso à transparência em destaque no 1º nível.
3. `3.1` **Receitas / Duodécimos recebidos** (previsão vs. repasses mensais recebidos).
4. `4.1` Despesas (empenhos, liquidações e pagamentos).
5. `4.2` Classificação orçamentária completa das despesas.
6. `4.3` Vínculo direto de cada empenho à licitação/dispensa/inexigibilidade de origem.
7. `11.5` **RGF** (Relatório de Gestão Fiscal — quadrimestral ou semestral conforme porte).

## 2. Os 5 Itens de Verificação em Toda Tela de Consulta
1. **Disponibilidade (30% — tudo ou nada):** dados abertos em **tabela HTML estruturada na tela** (nunca obrigar PDF para ler dados), sem login e sem redirecionamento para sistemas legados externos.
2. **Atualidade (30%):** exibir a **data real da última atualização efetiva do conteúdo** (PROIBIDO exibir data/hora automática do acesso!). SLAs: `30 dias` regra geral; `180 dias` estagiários/terceirizados; `quadrimestral/semestral` RGF; `anual` Balanço/PCA/e-SIC/Pesquisa.
3. **Série Histórica (20%):** filtro de exercício cobrindo no mínimo **3 anos anteriores** (`2023, 2024, 2025` + `2026`).
4. **Gravação de Relatórios (10%):** exportação real em formato editável (`CSV`, `XLSX`, `JSON`) + `PDF` pesquisável, respeitando os filtros ativos.
5. **Filtro de Pesquisa Específico (10%):** filtros próprios em cada consulta (ano, mês, nome, CPF/CNPJ mascarado, situação), além da **Busca Global (`1.4`)** insensível a acentos/maiúsculas/plural.

## 3. Componentes Obrigatórios do Motor PNTP
- **Deep-Links Únicos:** cada critério tem URL própria limpa e estável para auditoria do TCE/Radar.
- **Declaração Formal de Não Ocorrência:** componente institucional dedicado (período, justificativa e data real) separado das tabelas ativas — nunca misturar linhas `"DECLARAÇÃO - não houve..."` dentro de tabelas de projetos ou contratos. *(Bloquear uso indevido no PCA `8.6` quando houver licitações/contratos).*
- **Separação Estrita e-SIC (`Dim. 12`) vs. Ouvidoria (`Dim. 14`):** formulários, rotas e protocolos distintos.
- **Radar da Transparência (`2.9`):** link direto no 1º nível para `https://radardatransparencia.atricon.org.br/`.
- **Acessibilidade (`Dim. 13`):** WCAG 2.1 AA, breadcrumbs em todas as páginas, Alto Contraste, `A- / A / A+`, Mapa do Site e gatilho único do VLibras — **zero widgets flutuantes sobrepondo conteúdo**.
- **LGPD (`Dim. 15`):** DPO (Encarregado), Política de Privacidade, mascaramento de CPF, Dados Abertos (`JSON/CSV/XLSX`) e Pesquisa de Satisfação + Resultados.
- **Lista Dedicada de Fiscais de Contrato (`9.3`)** e **Ordem Cronológica de Pagamentos (`9.4`)** em telas próprias.

## 4. Dimensão 20 — Alimentação Automática pelo Módulo Legislativo
- `20.1` Vereadores (foto, partido, biografia, comissões)
- `20.2` Leis e atos infralegais produzidos (Lei Orgânica, Regimento, Leis, Resoluções, Decretos Legislativos)
- `20.3` Projetos de lei + tramitação completa (ementa, anexos, pareceres, relator, situação)
- `20.4` Pauta das sessões do Plenário
- `20.5` Pauta das Comissões
- `20.6` Atas das sessões + Lista de Presença dos Vereadores
- `20.7` Lista de Votações Nominais
- `20.8` Julgamento das Contas do Prefeito (Decreto Legislativo + Ata/Resumo)
- `20.9` Transmissão de sessões/audiências (embed YouTube/TV)
- `20.10` Cotas parlamentares / verba indenizatória (ou declaração formal)
- `20.11` Relatório de atividades parlamentares por vereador (gerado automaticamente)

## 5. Módulos Extras Publicados na Transparência
- **Patrimônio:** relação aberta de bens móveis, imóveis, estado de conservação, setor, tombamento e baixas/leilões (`CSV/XLSX/JSON`).
- **Frota e Combustível:** relação oficial da frota e gastos mensais por veículo/combustível/litros/valor (`CSV/XLSX/JSON`).
