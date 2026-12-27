---
trigger: always_on
description: Regras legais e parâmetros regimentais reais da Câmara Municipal de Angical do Piauí-PI (preset padrão do SaaS)
---

# Regras Regimentais Padrão — Regimento Interno & Lei Orgânica (Angical do Piauí-PI)

Referência legal: **Resolução nº 03/2012** (Regimento Interno + Emendas 001/2017 e 002/2017) e **Lei Orgânica do Município (10/02/2012)**. Todo prazo e parâmetro abaixo deve ser **configurável por Câmara** no banco (`ChamberRegimentConfig`), vindo pré-preenchido com estes valores reais:

## 1. Estrutura e Funcionamento
- **Composição:** `9` Vereadores (LOM Art. 36).
- **Mesa Diretora (biênio, 1 reeleição):** Presidente, 1º Vice-Presidente, 2º Vice-Presidente, 1º Secretário e 2º Secretário (RI Art. 10–11; Emenda 002/2017).
- **Período Legislativo:** `01/02 a 15/07` e `01/08 a 20/12` (Recesso: `16–31/07` e `21/12–31/01` — RI Art. 5º).
- **Sessões Ordinárias:** Semanais, sextas-feiras às `19:00`, duração até `3 horas` (RI Art. 130; mín. 4/mês — LOM Art. 47 §1º).
- **4 Partes da Sessão (RI Art. 131–135):** Pequeno Expediente (`30 min`), Grande Expediente (`45 min`), Ordem do Dia (`60 min`), Considerações Finais (`45 min`).
- **Local Obrigatório (Base p/ Presença Geolocalizada):** Sede oficial da Câmara (RI Art. 3º e Art. 124; LOM Art. 49).
- **Livros Digitais Autorizados:** RI Art. 198 §2º e LOM Art. 22 §2º autorizam substituição de livros físicos por sistema informatizado.

## 2. As 4 Comissões Permanentes (3 Membros Cada — RI Art. 39, 40, 42, 44, 57–60)
1. **CLJRF** — Legislação, Justiça e Redação Final *(sempre em 1º lugar em todas as proposições — Art. 57 §3º; parecer contrário unânime por inconstitucionalidade arquiva o projeto, exceto veto — Art. 57 §1º)*.
2. **CFO** — Finanças e Orçamento *(obrigatória em matéria financeira/orçamentária/subsídios/contas — Art. 58)*.
3. **COSPA** — Obras, Serviços Públicos, Agroindústria, Comércio e Turismo (Art. 59).
4. **CESAS** — Educação, Saúde e Assistência Social (Art. 60).

**Restrições obrigatórias no cadastro de comissões:**
- O **Presidente da Câmara NÃO pode participar** de Comissão Permanente, CPI ou Processante (Art. 40 §2º).
- O mesmo Vereador pode integrar no máximo **2 Comissões Permanentes** (Art. 44 §2º).
- Alerta de destituição por faltas: `3` reuniões consecutivas ou `5` intercaladas na comissão (Art. 46).

## 3. Fluxo e Prazos Legais Obrigatórios
- **Antecedência de Protocolo na Secretaria:** `48 horas` antes da sessão ordinária (Art. 102).
- **Entrega digital de cópias aos Vereadores / Pauta / Ata anterior:** `24 horas` antes da sessão (Art. 110 §1º, Art. 128 §2º, Art. 134 §9º).
- **Prazo das Comissões (Art. 53):**
  - **Normal (Ordinário):** `10 dias` (permite pedido de vista de `3 dias` — Art. 51 VI).
  - **Urgência (Simples/Especial) e Emendas:** `5 dias` (metade do prazo; pedido de vista **proibido** — Art. 53 §2º e Art. 118 §1º).
  - **Orçamento (PPA/LDO/LOA), Códigos e Contas TCE-PI:** `20 dias` (dobro — Art. 53 §1º, 179, 183 §2º, 184).
  - **Avocação pelo Presidente da Comissão (se Relator atrasar):** `48 horas` (Art. 51 VII).
- **Trava Regimental de Pauta (Art. 111 §2º):**
  - **BLOQUEAR** inclusão na Ordem do Dia enquanto faltarem pareceres das comissões obrigatórias *(exceto Indicações e Requerimentos — Art. 99–100)*.
  - **Válvula de segurança auditada (prazo vencido):** dispensa formal votada pelo Plenário (Art. 55–56) ou suspensão na Ordem do Dia para parecer conjunto na hora em Urgência Especial (Art. 118 §2º).
- **Turnos de Discussão (Art. 143–144 / LOM Art. 54):**
  - `1 Discussão Única`: Urgência, PL Executivo com prazo, Veto, Decreto Legislativo, Resolução, Requerimentos, Emendas, Contas.
  - `2 Discussões` (em sessões diferentes — Art. 144 §1º): PL Ordinária/Complementar em regime normal.
  - `Emenda à Lei Orgânica`: 2 turnos, interstício mínimo `10 dias`, aprovação `2/3` em ambos.

## 4. Quóruns, Votos e Cronômetro da TV
- **Quórum de Abertura:** `1/3` dos membros (`3/9`) — Art. 126.
- **Quórum de Deliberação (Ordem do Dia):** **Maioria Absoluta** presente (`5/9`) — Art. 126 e Art. 134 §2º.
- **Maioria Simples:** maioria dos presentes (regra geral — Art. 157).
- **Maioria Absoluta (`5/9`):** Leis Complementares, Códigos, Plano Diretor, Cargos/Salários, Subsídios, Empréstimos, Rejeição de Veto (Art. 158; LOM Art. 61).
- **Dois Terços (`6/9`):** Regimento Interno, Alienação/Aquisição de Imóveis, Títulos Honoríficos, Denominação de Vias, Concessões, Rejeição de Parecer Prévio do TCE-PI sobre Contas, Denúncia/Cassação (Art. 159).
- **Regra do Voto do Presidente (Art. 33):** Só vota em: (I) Eleição da Mesa, (II) matérias que exigem **Maioria Absoluta ou 2/3**, ou (III) **desempate** (voto de minerva).
- **Retificação de Voto (Art. 175):** Permitida no App *enquanto o Presidente não proclamar o resultado*.
- **Impedimento (Art. 161 / LOM Art. 60 §único):** Vereador impedido não vota, mas sua presença conta para quórum.
- **Cronômetro Oficial da Tribuna (Art. 156 + Art. 82):** `3 min` (retificação ata, questão de ordem, aparte), `5 min` (requerimento, encaminhamento, justificativa, Grande Expediente, Considerações Finais), `10 min` (discutir PL, Decreto, Resolução, Veto), `15 min` (Orçamento, Contas, Cassação). Líderes partidários têm `+1/3` do tempo.

## 5. Pós-Votação e Financeiro
- **Autógrafo ao Prefeito:** até `10 dias úteis` após aprovação (LOM Art. 58).
- **Sanção / Veto do Prefeito:** `15 dias úteis` (silêncio = sanção tácita; veto comunicado em `48h`; Câmara julga veto em `30 dias` em votação aberta, maioria absoluta — Art. 113 / LOM Art. 58).
- **Julgamento das Contas do Prefeito:** prazo máximo `90 dias` após leitura do parecer TCE-PI (LOM Art. 63 §9º).
- **Publicação no Diário Oficial:** até `10 dias` (LOM Art. 21 §1º).
- **Duodécimo da Câmara:** repasse até o **dia 20 de cada mês** (LOM Art. 90).
