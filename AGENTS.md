---
description: Regras centrais de arquitetura, SaaS Multi-Câmara e organização do projeto Câmara Digital SaaS
---

# AGENTS.md — Câmara Digital SaaS (Ecossistema para Câmaras Municipais)

Este repositório contém um **SaaS Multi-Câmara** focado exclusivamente no **Poder Legislativo Municipal (Câmaras Municipais)**, integrando:
1. **Sistema Legislativo Integrado** (Protocolo, Despacho do Presidente, 4 Comissões com parecer/voto individual e trava de pauta, Emendas, Sessão ao Vivo, Ata Semiautomática e Autógrafo/Sanção/Veto).
2. **Plenário ao Vivo** (App Mobile PWA leve para celulares Android de ~R\$ 1.000 com presença antifraude GPS+Wi-Fi+QR + Painel Eletrônico em TV via tempo real).
3. **Portal da Transparência Exclusivo da Câmara (PNTP 2026 — Selo Diamante)** + **Motor de Alertas de Prazos** (semáforo + botão de Declaração de Não Ocorrência).
4. **Módulos Administrativos Internos** integrados à Transparência: **Controle de Patrimônio** e **Controle de Combustível/Frota**.

---

## Regras Inegociáveis de Arquitetura

1. **Isolamento SaaS Multi-Câmara (`chamberId` obrigatório):**
   - **TODA** tabela de negócio e **TODA** query/API deve filtrar por `chamberId` (identificada por slug/subdomínio da Câmara ou sessão autenticada).
   - Nunca vazar dados, usuários, proposições, atas ou documentos de uma Câmara para outra.
   - Parâmetros regimentais (nº de vereadores, prazos em dias, nomes das comissões, dia/hora da sessão, coordenadas GPS e rede Wi-Fi do Plenário) vivem na configuração da `Chamber`, nunca fixos (*hardcoded*) no código — usando **Angical do Piauí-PI** como preset/seed padrão.

2. **Foco 100% Legislativo (Zero Ruído de Prefeitura):**
   - Nunca incluir seções exclusivas do Poder Executivo (ex.: *Tributos, Código Tributário, Dívida Ativa, RREO, PPA/LDO/LOA do Executivo, Renúncias de Receita, Saúde/Farmácias, Fila de Creches, Conselhos Municipais*).
   - Na dimensão Receita (`3.1`), apresentar **Duodécimos / Repasses Recebidos** (LOM Art. 90 — repasse até dia 20).

3. **Zero Retrabalho (Publicação Automática):**
   - Finalizar uma **Ata** deve publicar automaticamente os registros correspondentes na **Dimensão 20** do Portal da Transparência (`20.2` a `20.11`) e atualizar a **data real de atualização** no Motor PNTP.
   - Cadastros de **Patrimônio** e **Combustível/Frota** alimentam automaticamente suas respectivas abas públicas no Portal da Transparência.

4. **Trilha de Auditoria Imutável (`AuditLog`):**
   - Todo voto em comissão, voto em plenário, registro de presença, destravamento excepcional de pauta, retificação de voto (Art. 175) e baixa patrimonial/abastecimento deve gravar log imutável com usuário, timestamp, IP/contexto e payload.

5. **UX Ultra-Simples no App PWA do Vereador:**
   - Projetado para rodar leve em celulares Android de entrada (~R\$ 1.000, 4GB RAM).
   - Botões grandes, alto contraste, confirmação em 2 toques na votação (`SIM`, `NÃO`, `ABSTENÇÃO`), reconexão automática se o Wi-Fi oscilar e contingência auditada no Painel da Mesa Diretora.

6. **Stack Oficial e Deploy Alvo (Hostinger VPS KVM 2 — 8 GB RAM compartilhada com Fibran1):**
   - **Next.js (App Router, `output: "standalone"`) + React + TypeScript + Tailwind CSS**
   - **PostgreSQL 16 + Prisma ORM** (multi-câmara com `chamberId`, container `camara-postgres` apenas em rede interna — **NUNCA expor porta `5432` no host**)
   - **Tempo Real:** WebSocket / SSE estável atrás do **Caddy 2** (que já ocupa as portas `80` e `443` da VPS via `fibran1-caddy` com HTTPS Let's Encrypt automático) para sincronizar Mesa Diretora ↔ App do Vereador ↔ Painel TV (`/painel-tv`).
   - **Convivência limpa na mesma VPS (`/opt/camara-digital-saas`):**
     - **NÃO abrir portas `80` nem `443`** no `docker-compose.prod.yml` da Câmara (para nunca conflitar com `fibran1-caddy`).
     - Incluir `infra/Dockerfile`, `infra/docker-compose.prod.yml` (`name: camara-prod`, container `camara-web` na porta interna `3000`, rede interna `camara_internal` + suporte a rede externa compartilhada com o Caddy), `infra/Caddyfile.snippet` pronto para adicionar o domínio da Câmara no Caddy, e endpoint `/api/health`.
     - Suporte a subdomínios multi-câmara via `x-forwarded-host` e leitura segura de IP real via `x-forwarded-for` / `x-real-ip` (essencial para validação do Wi-Fi do Plenário atrás do Caddy).
   - **Exportações reais:** `CSV`, `XLSX`, `JSON` e `PDF` pesquisável + Acessibilidade **WCAG 2.1 AA** (sem widgets flutuantes sobrepondo conteúdo).

---

## Divisão Recomendada de Módulos (Time de 5 Agentes)

1. **Fundação (Executar Primeiro):** Schema Prisma multi-câmara, autenticação/RBAC, Design System, Seed de Angical do Piauí-PI e utilitários compartilhados.
2. **Agente Legislativo:** Protocolo, Despacho, Comissões, Trava Regimental, Prazos, Emendas, Ata e Autógrafo.
3. **Agente Plenário ao Vivo:** App PWA (`/vereador`), Painel da Mesa (`/mesa`), Painel TV (`/painel-tv`) e tempo real.
4. **Agente Transparência & Alertas:** Portal Público PNTP 2026 (`/transparencia`), Busca Global, e-SIC/Ouvidoria separados, Semáforo de Alertas e Autoavaliação Selo Diamante.
5. **Agente Patrimônio & Combustível:** Gestão de Bens (QR Code, TRB, Depreciação, Inventário) e Frota/Combustível (Hodômetro, Alertas `km/L`, Cotas).
6. **Agente QA / Auditor:** Testes automatizados + validação real no navegador (fluxo de sessão + 7 Essenciais PNTP + zero 404).
