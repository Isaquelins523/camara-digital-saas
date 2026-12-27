# Câmara Digital SaaS

**Ecossistema Digital Completo para Câmaras Municipais (Poder Legislativo)** — unindo Processo Legislativo Integrado, Plenário ao Vivo em baixo custo (App PWA para celulares de ~R\$ 1.000 + TV), Portal da Transparência PNTP 2026 (Selo Diamante), Motor de Alertas de Prazos, Controle de Patrimônio e Controle de Combustível/Frota em arquitetura **SaaS Multi-Câmara**.

## Estrutura Planejada do Workspace

- `AGENTS.md` — Regras centrais de arquitetura, isolamento SaaS (`chamberId`) e divisão dos 5 agentes.
- `.agents/rules/regimento-angical.md` — Artigos, prazos, 4 comissões e quóruns reais do Regimento Interno e Lei Orgânica de Angical do Piauí-PI (preset padrão configurável por Câmara).
- `.agents/rules/pntp-2026-camara.md` — Regras da Cartilha PNTP 2026 (7 Essenciais da Câmara + Dimensão 20 + Motor de Alertas).
- `docs/ARQUITETURA-E-PLANO.md` — Plano técnico e funcional completo do produto.
- `docs/Fluxograma-Sistema-Camara-Municipal.pdf` — Fluxograma e System Design ilustrativo (4 páginas) para alinhamento de produto.

## Próximos Passos Recomendados

1. Abrir esta pasta (`camara-digital-saas`) como **workspace ativo** no Antigravity.
2. **Tempo 1 (Fundação — `/boost`):** Criar o app Next.js + TypeScript + Tailwind + Prisma (PostgreSQL) com schema multi-câmara, autenticação/RBAC, Design System e seed da Câmara modelo (Angical do Piauí-PI).
3. **Tempo 2 (Módulos em Paralelo — `/teamwork`):** Desenvolver os 4 módulos integrados + auditoria QA/PNTP no navegador.
