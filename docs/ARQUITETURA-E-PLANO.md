# Plano de Arquitetura e Produto — Ecossistema Digital Completo para Câmaras Municipais (Legislativo Integrado + Transparência PNTP 2026)

> [!IMPORTANT]
> **Modo de Planejamento:** Nenhum arquivo de código ou projeto foi criado ainda. Este plano foi reposicionado para **foco exclusivo em Câmaras Municipais (Poder Legislativo)**, unindo a nova ideia do **Sistema Legislativo Integrado (Protocolo → Comissões → App do Vereador → Painel TV → Ata → Transparência Automática)** com o **Portal da Transparência PNTP 2026 (Selo Diamante)**, o **Motor de Alertas de Prazos** e os módulos de **Patrimônio** e **Combustível/Frota**.

---

## 1. Visão do Produto e Grande Diferencial

A grande virada dessa proposta é transformar o trabalho diário da Câmara em **transparência automática (Zero Retrabalho)**:

- Hoje, a maioria das Câmaras usa papel/PDF solto na secretaria, vota no grito ou em painéis físicos caríssimos (que custam dezenas de milhares de reais) e depois tenta "correr atrás" para subir arquivos no Portal da Transparência — atrasando prazos e perdendo nota no **PNTP / Atricon**.
- Com o nosso sistema, **o próprio fluxo legal dentro da Câmara alimenta o Portal da Transparência automaticamente**: protocolou → passou nas comissões com parecer e voto individual → entrou na pauta → vereador marcou presença no celular e votou ao vivo na TV → secretária fechou a Ata → **tudo já nasce publicado e auditável no Portal da Transparência**, cumprindo a **Dimensão 20 da [Cartilha-PNTP-2026.pdf](file:///c:/Users/Isaque%20Lins/Downloads/Cartilha-PNTP-2026.pdf)** e zerando o retrabalho.
- **Viabilidade de baixo custo para Câmaras pequenas e médias:** o sistema roda em **celulares Android de entrada (~R\$ 800 a R\$ 1.000)** adquiridos pela Câmara para cada vereador + **1 TV comum/Smart TV no Plenário**, substituindo mesas/consoles eletrônicos proprietários caros.

---

## 2. Como Funciona o Trâmite Legal no Legislativo Municipal (Base Regimental)

Respondendo diretamente à dúvida sobre a ordem legal (*"Depois do protocolo, vai para as comissões ou para o Presidente?"*), o rito padrão do **Processo Legislativo Municipal** brasileiro (Constituição Federal, Lei Orgânica do Município e Regimento Interno) segue esta sequência — que o nosso sistema vai modelar com **prazos configuráveis por Regimento Interno**:

```mermaid
flowchart TD
    A["1. Protocolo / Recepção (Numeração, Origem, Tipo e Regime)"] --> B["2. Triagem Secretaria Legislativa (Conferência Formal / Controle Interno / Jurídico)"]
    B --> C["3. Despacho do Presidente da Câmara (Define Comissões e Leitura no Expediente)"]
    C --> D["4. Leitura no Expediente da Sessão (Conhecimento Público e Oficial)"]
    D --> E["5. Distribuição às Comissões Permanentes (CCJ, Finanças, Temáticas)"]
    E --> F{"Prazo Legal Configurável (Ex.: 5d Urgência / 15d Ordinário)"}
    F -->|"Dentro do prazo"| G["Análise e Voto Individual de cada Membro + Parecer do Relator"]
    F -->|"Prazo vencido"| H["Alerta Vermelho + Registro de Omissão (Exceção Regimental: Relator Especial / Avocação)"]
    G --> I{"Trava Regimental: Pareceres Obrigatórios Concluídos?"}
    H --> I
    I -->|"Não"| E
    I -->|"Sim"| J["6. Liberado para Pauta / Ordem do Dia (App Vereador + Transparência 20.4)"]
    J --> K["7. Sessão Plenária ao Vivo (Presença GPS+Wi-Fi+QR, Emendas, Votação no Celular, Painel TV)"]
    K --> L["8. Gerador Semiautomático de Ata (Secretária revisa e finaliza)"]
    L --> M["9. Pós-Votação: Autógrafo ao Prefeito (Sanção/Veto) ou Promulgação pela Câmara"]
    L --> N["10. Publicação Automática no Portal da Transparência (Dimensão 20 + Motor PNTP)"]
```

### Detalhamento Prático de Cada Etapa
1. **Protocolo (Recepção):** Entrada de qualquer matéria (Projeto de Lei do Executivo ou Vereador, Projeto de Lei Complementar, Decreto Legislativo, Resolução, Indicação, Requerimento, Moção, Ofício). Gera número sequencial (`PL 015/2026`), data/hora, anexos e define o **Regime de Tramitação** (*Ordinário*, *Prioridade* ou *Urgência*).
2. **Secretaria Legislativa → Despacho da Presidência:** A Secretaria confere requisitos mínimos (e, quando cabível, encaminha para parecer técnico da **Procuradoria Jurídica** ou **Controle Interno**). Em seguida, **vai ao Presidente da Câmara**, que é quem tem competência regimental para **despachar** a matéria, determinar a leitura no Expediente e indicar exatamente **quais Comissões Permanentes** devem opinar.
3. **Comissões Permanentes (O coração do controle de trabalho):**
   - Exemplos padrão: **CCJ** (Constituição, Justiça e Redação), **CFO** (Finanças e Orçamento) e Comissões Temáticas (Saúde, Educação, Obras).
   - Cada membro da comissão recebe a matéria automaticamente no seu celular/painel com o **contador regressivo do prazo legal** (ex.: **5 dias** em urgência; **10 a 15 dias** ordinário — parametrizável no cadastro da Câmara conforme o Regimento Interno local).
   - **Análise e Voto Individual Obrigatório:** cada membro da comissão registra sua manifestação (`Favorável`, `Contrário`, `Favorável com Emenda` ou `Voto em Separado`) com justificativa escrita. O Relator consolida o **Parecer da Comissão**, e o resultado (unânime ou por maioria) fica gravado com nome de cada vereador.
   - **Trava Regimental na Pauta:** o sistema **bloqueia a inclusão do projeto na Ordem do Dia** enquanto faltar parecer obrigatório das comissões.
   - **Válvula de Segurança Legal (Omissão de Prazo):** nos Regimentos Internos brasileiros, se uma comissão perder o prazo fatal, a pauta não pode ficar sequestrada para sempre. O sistema dispara alerta vermelho, registra publicamente o vencimento do prazo e só permite destravar mediante ato formal auditado previsto no Regimento (ex.: **Avocação pelo Presidente** com designação de **Relator Especial** ou requerimento de **Urgência Especial** votado em Plenário).
4. **Pauta (Ordem do Dia) e Emendas:** Liberado pelas comissões, o projeto entra na pauta da sessão. Antes ou durante a discussão, vereadores podem protocolar **Emendas** (*Supressiva, Modificativa, Aditiva ou Substitutiva*), que ficam vinculadas ao projeto para votação destacada.
5. **Sessão Plenária + Votação + Ata:** No dia da sessão, todos os vereadores visualizam no celular o projeto completo, todos os pareceres, votos das comissões e emendas; registram presença; votam ao vivo vendo o placar na TV; e a secretária fecha a **Ata** puxando automaticamente todos os registros da sessão.
6. **Fechamento Legal (Autógrafo → Sanção/Veto → Lei):** Se aprovado um Projeto de Lei, o sistema gera o **Autógrafo de Lei** para envio ao Prefeito e controla o prazo de **15 dias úteis** de sanção ou veto (se houver veto, reabre tramitação de apreciação de veto na Câmara).

---

## 3. Arquitetura dos 5 Pilares do Ecossistema

```mermaid
flowchart TB
    subgraph Interno["Camada Legislativa e Operacional da Câmara"]
        PROT["1. Protocolo, Tramitação e Comissões (Trava Regimental + Prazos)"]
        MESA["2. Painel da Mesa Diretora e Secretaria (Sessão + Gerador de Ata)"]
        APP["3. App do Vereador — PWA Mobile (Celular ~R$ 1.000: Comissões, Presença e Voto)"]
        TV["4. Painel Eletrônico de Plenário (Tela TV em Tempo Real via WebSocket)"]
    end

    subgraph Gestao["Camada de Conformidade e Gestão Interna"]
        ALERT["Motor de Alertas (Prazos PNTP + Prazos de Comissões via Painel/E-mail/WhatsApp)"]
        PAT["Módulo Controle de Patrimônio (Bens, QR Code, TRB, Depreciação, Inventário)"]
        COMB["Módulo Controle de Combustível/Frota (Hodômetro, Alertas km/L, Cotas)"]
    end

    subgraph Publico["Camada Pública — Portal da Transparência da Câmara"]
        PORTAL["Portal da Transparência Exclusivo Câmara (PNTP 2026 — 7 Essenciais + Dim. 1–15 e 20)"]
        API["Dados Abertos (JSON / CSV / XLSX) + Busca Global + WCAG 2.1"]
    end

    DB[("PostgreSQL + Storage + Realtime WebSocket")]

    PROT --> DB
    MESA --> DB
    APP <-->|"Tempo real"| DB
    TV <-->|"Tempo real"| DB
    ALERT --> DB
    PAT --> DB
    COMB --> DB
    DB -->|"Publicação automática ao concluir Ata / Cadastros"| PORTAL
    DB --> API
```

### 3.1. App do Vereador (Projetado para Celulares de ~R\$ 1.000)
- **Por que PWA (Progressive Web App) Mobile-First (com opção futura de APK/Kiosk)?**
  - Roda com fluidez extrema em aparelhos Android de entrada (4 GB RAM, ~R\$ 800–R\$ 1.000), consome pouca bateria e memória, instala como ícone na tela inicial sem burocracia de Play Store e atualiza instantaneamente para todos os vereadores.
  - Como o aparelho é institucional (fornecido pela Câmara), pode ser entregue em **modo restrito/fixação de app** com login individual por PIN/biometria.
- **Presença com Geolocalização + Proteção Antifraude (3 camadas):**
  - *Problema real:* GPS puro dentro de prédios pode falhar ou ser burlado por apps de *Fake GPS*.
  - *Nossa solução:* o check-in de presença valida: **(1) Geofencing GPS** no raio configurado da sede da Câmara + **(2) Conexão na rede Wi-Fi oficial do Plenário** (validação de IP/rede local) + **(3) Código/QR rotativo exibido no Painel da TV** (trocado a cada 60s enquanto a presença estiver aberta pelo Presidente). Garante presença física real sem dor de cabeça técnica!
- **Telas do App do Vereador:**
  1. **Minhas Comissões & Prazos:** lista de projetos aguardando parecer com semáforo de prazo, leitura do PDF/texto e formulário de **Análise + Voto Individual**.
  2. **Sessão de Hoje (Ordem do Dia):** pauta completa, inteiro teor dos projetos, pareceres de cada comissão, emendas e histórico de votos.
  3. **Votação ao Vivo:** quando o Presidente libera a matéria, abre a cédula digital (`SIM`, `NÃO`, `ABSTENÇÃO`) com tela de confirmação de 2 toques e comprovante instantâneo.
  4. **Meu Mandato:** resumo automático das suas presenças, projetos apresentados, pareceres emitidos e votações.

### 3.2. Painel Eletrônico de Plenário (Tela para TV / Telão)
- Acessado via navegador em tela cheia (`/painel-tv`) em qualquer Smart TV ou TV + TV Box barato.
- Atualização instantânea via **WebSocket** (latência < 500ms):
  - **Modo Quórum / Presença:** mostra grade de vereadores (Presente / Ausente), total de presentes e QR Code/PIN rotativo para check-in.
  - **Modo Discussão / Tribuna:** exibe projeto em pauta, status dos pareceres das comissões e **cronômetro regressivo de fala** (com alerta sonoro suave e cores verde/amarelo/vermelho).
  - **Modo Votação Nominal ao Vivo:** foto, nome, partido e voto de cada vereador em tempo real (`Verde = SIM`, `Vermelho = NÃO`, `Amarelo = ABSTENÇÃO`, `Cinza = AUSENTE`), barra de apuração considerando o quórum legal da matéria (*Maioria Simples*, *Absoluta* ou *2/3* + voto de desempate do Presidente) e carimbo final `APROVADO` / `REJEITADO`.

### 3.3. Painel da Secretaria / Mesa Diretora e Gerador Semiautomático de Ata
- Controla a sessão em tempo real: abrir sessão, abrir/fechar presença, chamar projetos da pauta, registrar emendas de plenário, abrir/encerrar votação, acionar cronômetro de tribuna e lançar justificativa de ausência.
- **Gerador Automático de Ata:** ao clicar em *"Encerrar Sessão e Gerar Ata"*, o sistema monta automaticamente o documento estruturado com:
  - Cabeçalho oficial, número da sessão, data, horários de abertura e encerramento;
  - Lista exata de vereadores presentes e ausentes (com justificativas);
  - Matérias lidas no Expediente;
  - Cada item deliberado na Ordem do Dia, resumo dos pareceres das comissões, emendas votadas e **resultado nominal completo** (quem votou SIM, NÃO ou se absteve);
  - Campo editável para a secretária adicionar resumos de pronunciamentos/observações, gerar o PDF oficial e clicar em **"Finalizar Ata e Publicar na Transparência"**.

### 3.4. Portal da Transparência Exclusivo da Câmara (PNTP 2026 — Selo Diamante)
Mantém integralmente as correções levantadas no diagnóstico do portal de referência (`camaratanquedopiaui.pi.gov.br/transparencia`), agora **100% focado no Poder Legislativo**:
- **Zero itens de Prefeitura:** fora *Tributos*, *Código Tributário*, *Dívida Ativa*, *Saúde/Creches*, *PPA/LDO/LOA do Executivo*, *RREO* e *Conselhos Municipais*.
- **Interface Unificada e Moderna:** acaba com o redirecionamento para sistemas legados (como SCPI 9.0) e links 404; barra de acessibilidade WCAG 2.1 limpa sem widgets flutuantes cobrindo o conteúdo; busca global real; KPIs do Legislativo no topo; tabelas HTML estruturadas com filtros específicos, série histórica de 3 anos (`2023–2025` + `2026`) e exportação `CSV`, `XLSX`, `JSON` e `PDF`.
- **7 Critérios Essenciais da Câmara blindados:** `1.1`, `1.2` (Prioritárias), `3.1` (Duodécimos/Repasses recebidos), `4.1`, `4.2`, `4.3` (Despesas/Empenhos ligados à licitação), `11.5` (RGF).
- **Dimensão 20 (Atividades Finalísticas do Legislativo) alimentada automaticamente pelo Sistema Legislativo:**
  - `20.1` Vereadores (foto, partido, biografia, comissões)
  - `20.2` Leis e atos infralegais produzidos
  - `20.3` Projetos de lei + tramitação completa (com pareceres e votos de comissão)
  - `20.4` Pauta das sessões do Plenário
  - `20.5` Pauta das Comissões
  - `20.6` Atas das sessões + lista de presença dos vereadores
  - `20.7` Votações nominais
  - `20.8` Julgamento das Contas do Prefeito
  - `20.9` Transmissão das sessões (YouTube/TV)
  - `20.10` Cotas parlamentares / verba indenizatória (ou declaração formal)
  - `20.11` Relatório de atividades por parlamentar (gerado automaticamente!)

### 3.5. Motor Unificado de Alertas de Prazos (PNTP + Comissões)
Funciona em duas frentes integradas com **dono por setor**, **semáforo (Verde / Amarelo / Laranja / Vermelho)** e notificações via **Painel + E-mail + WhatsApp**:
1. **Alertas de Atualização PNTP 2026:** monitora a **data real** de atualização de cada critério da Câmara (30 dias geral; quadrimestral/semestral para RGF; 180 dias para estagiários/terceirizados; anual para Balanço/PCA/e-SIC). Inclui o **botão de 1 clique *"Confirmar Não Ocorrência no Período"*** (que publica a declaração formal com data real e zera o alerta, bloqueado nos itens vedados pela Cartilha). Vencimentos escalonam automaticamente para o **Controle Interno**.
2. **Alertas Regimentais do Legislativo:** cobra vereadores/relatores quando o prazo do parecer na comissão está vencendo (ex.: 48h antes no regime de urgência), avisa a Secretaria sobre prazos de pauta e avisa sobre prazo de sanção/veto do Executivo.

### 3.6. Módulos Administrativos Complementares da Câmara (Integrados à Transparência)
- **Controle de Patrimônio da Câmara:** cadastro analítico de bens móveis/imóveis, tombamento com impressão de **QR Code**, **Termo de Responsabilidade (TRB)** por setor/gabinete, movimentações, depreciação linear automática (MCASP/NBC T SP), inventário físico via celular e baixas → publica automaticamente a aba **Patrimônio** na Transparência.
- **Controle de Combustível e Frota da Câmara:** cadastro de veículos/motoristas (CNH), requisições com segregação de funções, validação obrigatória de **hodômetro** (foto opcional), cálculo automático de `km/L` com **alertas de anomalia** (acima do tanque, consumo fora da faixa, múltiplos abastecimentos/fim de semana), cotas e saldo contratual → publica automaticamente a aba **Frota e Combustível** na Transparência.

---

## 4. Estrutura Técnica e Stack Recomendada

- **Aplicação Full-Stack Unificada (Web + PWA + Painel TV):** **Next.js (App Router) + React + TypeScript + Tailwind CSS**.
  - Mesmo projeto serve: Portal Público da Transparência (SSR rápido + SEO), Painel Administrativo/Secretaria, **App PWA do Vereador** (`/vereador`) e **Painel Eletrônico de TV** (`/painel-tv`).
- **Tempo Real (Votação, Quórum e Cronômetro na TV):** WebSockets / Supabase Realtime (ou Socket.IO em servidor Node dedicado), garantindo sincronização instantânea entre Mesa Diretora, Celulares dos Vereadores e TV do Plenário.
- **Banco de Dados & Auditoria:** **PostgreSQL + Prisma ORM** (multi-câmara desde o dia 1 via `chamber_id` / `tenant_id`, preparado para virar SaaS), com trilha de auditoria imutável (`audit_logs`) para cada voto, parecer, presença e alteração de pauta.
- **Exportações & Documentos:** geração nativa de **PDF oficial** (Parecer da Comissão, Ata da Sessão, Autógrafo, TRB de Patrimônio, Comprovante de Voto) e exportações abertas **XLSX / CSV / JSON** para o Portal da Transparência.

### Entidades Principais do Banco de Dados (Resumo Conceitual)
- `Chamber` (configuração da Câmara, brasão, cores, **regras do Regimento Interno**: prazos ordinário/urgência, quóruns, coordenadas GPS + IP Wi-Fi do Plenário).
- `User` / `Councilor` (vereadores, partido, biografia, cargo na Mesa Diretora, servidores da secretaria, jurídico, controle interno).
- `Committee` & `CommitteeMember` (Comissões Permanentes/Temporárias, Presidente, Relator, Membros).
- `Proposition` (Protocolo, número/ano, tipo, autor, ementa, texto/anexos, regime, status, trava de pauta) + `PropositionMovement` (histórico completo de tramitação).
- `CommitteeReview` & `CommitteeMemberVote` (análise e voto individual de cada membro + parecer consolidado + prazo fatal).
- `Amendment` (emendas vinculadas ao projeto).
- `Session`, `SessionAttendance` (check-in GPS + Wi-Fi + QR + timestamp), `SessionAgendaItem`, `PlenaryVote` (voto nominal auditado) e `SessionMinutes` (Ata gerada/assinada).
- `TransparencyRecord` / `NonOccurrenceDeclaration` / `PntpAlertRule` (motor PNTP 2026 e régua de alertas).
- `Asset` / `AssetTransfer` / `InventoryCampaign` (Patrimônio) e `Vehicle` / `Driver` / `FuelLog` / `FuelAlert` (Combustível/Frota).

---

## 5. Estratégia de Construção em Fases (Para Entregar Valor Rápido)

Construir tudo de uma vez seria pesado demais. A estratégia ideal é dividir em fases testáveis onde **cada fase já demonstra valor real para apresentar a uma Câmara**:

1. **Fase 1 — MVP Navegável da Experiência Completa da Câmara (Protótipo Interativo de Alto Impacto):**
   - Portal da Transparência Moderno da Câmara (PNTP 2026) + Motor de Alertas de Prazos;
   - Fluxo interativo completo do **Sistema Legislativo**: Protocolo → Despacho → Comissão (parecer/voto individual + trava de pauta) → **Simulação ao vivo do App do Vereador + Painel de TV em tempo real** → Geração de Ata → Atualização instantânea na Transparência!
   - *Por que começar assim?* Em poucos passos vocês já têm uma demonstração viva para testar no celular + TV com vereadores/secretários reais e validar o produto antes de fechar contratos.
2. **Fase 2 — Backend Definitivo, Banco de Dados Real e Autenticação:**
   - PostgreSQL + Prisma, perfis de acesso (Protocolo, Secretaria, Presidente, Vereador, Controle Interno), WebSocket real multi-dispositivo (vários celulares votando juntos na mesma TV), geolocalização + Wi-Fi + QR rotativo, geração de PDFs oficiais (Ata, Parecer, Autógrafo).
3. **Fase 3 — Portal da Transparência Completo (Dimensões 1 a 15 + 20) & Motor de Alertas (E-mail/WhatsApp):**
   - Importadores CSV/XLSX para Despesas, Duodécimos, Folha, Licitações e Contratos; e-SIC e Ouvidoria separados; disparo real de alertas por e-mail/WhatsApp e Painel de Autoavaliação Selo Diamante.
4. **Fase 4 — Módulos Internos da Câmara (Patrimônio + Combustível/Frota):**
   - Gestão completa de bens (QR Code, TRB, depreciação, inventário) e frota/combustível (hodômetro, alertas `km/L`, cotas) integrados ao Portal da Transparência.

---

## 6. Plano de Verificação (Quando Aprovado para Execução)

### Verificações Automatizadas
- `lint`, `typecheck` (TypeScript) e `build` sem erros.
- Testes unitários das regras regimentais críticas:
  - Bloqueio de entrada na pauta enquanto faltar parecer obrigatório de comissão;
  - Cálculo de vencimento de prazo (ordinário vs. urgência) e disparo de escalonamento;
  - Apuração correta de quórum (*Maioria Simples*, *Absoluta*, *2/3* e voto de minerva);
  - Validação antifraude de presença (rejeição fora do raio/QR expirado) e unicidade de voto por vereador/matéria;
  - Regras de alertas PNTP, depreciação patrimonial e detecção de anomalias de combustível (`km/L`).

### Verificação Manual / Simulação Real de Plenário
- **Simulação de Sessão ao Vivo:** abrir o Painel da TV em uma tela, o Controle da Mesa em outra e o App do Vereador em celulares/abas distintas → testar check-in de presença, abertura de votação, voto simultâneo, atualização ao vivo na TV, fechamento da Ata e aparição imediata na aba pública do Portal da Transparência.
- **Auditoria PNTP 2026 (Perfil Câmara):** checar todos os 7 Essenciais + Dimensão 20, busca global, exportações `CSV/XLSX/JSON`, datas reais e acessibilidade WCAG 2.1.

---

## 7. Decisões para Alinharmos Antes de Começar (Open Questions)

> [!TIP]
> Não estamos executando código ainda — responda o que já estiver claro com seu parceiro para fecharmos o desenho exato do projeto:

1. **Ordem de prioridade do MVP:** com essa ideia nova do **Sistema Legislativo (Protocolo + Comissões + App do Vereador + Painel TV + Ata + Transparência)**, vocês querem começar a **Fase 1** por:
   - **(A)** Ecossistema unificado já na Fase 1 (Portal da Transparência da Câmara + Motor de Alertas + Fluxo Legislativo completo com App Mobile e Painel TV funcionando juntos); ou
   - **(B)** Primeiro o **Sistema Legislativo + App do Vereador + Painel TV**, e em seguida acoplar o Portal da Transparência + Patrimônio + Combustível?
2. **Celular do Vereador (App):** a abordagem **PWA (Web App instalável no navegador do Android)** — mais rápida, barata e que roda em qualquer celular de R\$ 1.000 sem depender da Play Store — atende vocês, ou existe exigência de aplicativo publicado na Google Play?
3. **Regimento Interno de Referência:** vocês já têm o **Regimento Interno** de alguma Câmara específica (ex.: Câmara de Tanque do Piauí) para usarmos os prazos reais dela como padrão inicial (mantendo tudo editável para outras Câmaras)?
4. **Tipo de Produto:** confirmam que a ideia é estruturar desde o início como **produto multi-câmara (SaaS)** para oferecer a várias Câmaras Municipais?
5. **Matriz de Referência PNTP:** ainda pretende enviar aquela matriz extra ou podemos seguir com a matriz completa da **Cartilha PNTP 2026** já mapeada?
