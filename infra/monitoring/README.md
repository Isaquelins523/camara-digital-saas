# Monitoramento Leve (Watchdog & UptimeRobot) — Câmara Digital SaaS

Guia operacional da camada enxuta de monitoramento na Hostinger VPS KVM 2, sem containers pesados adicionais.

## 1. O que o Watchdog verifica a cada 5 minutos
O script `infra/monitoring/watchdog.sh` executa 4 checagens contínuas:
1. **Aplicação HTTPS:** `curl -fsS --max-time 8 "https://${APP_BASE_DOMAIN}/api/health"` validando `"status":"ok"`.
2. **Containers Docker:** `camara-web`, `camara-postgres` e `fibran1-caddy` em execução (`Running=true`) e saudáveis (`Health=healthy` quando houver healthcheck).
3. **Disco (`/`):** uso abaixo de `DISK_THRESHOLD` (padrão `85%`).
4. **Memória RAM:** uso real baseado em `MemAvailable` (`/proc/meminfo`) abaixo de `RAM_THRESHOLD` (padrão `85%`), evitando falsos positivos por *page cache* do Linux.

### Controle Anti-Spam
O estado atual é salvo em `/tmp/camara-watchdog.state`:
- **`OK → FAIL`**: envia **1 único alerta** para os canais configurados.
- **`FAIL → FAIL`**: registra no log sem reenviar mensagens repetidas.
- **`FAIL → OK`**: envia **1 notificação de recuperação** (`RECUPERADO`).

## 2. Variáveis de Ambiente (`.env`)
Adicione no arquivo `/opt/camara-digital-saas/.env` conforme os canais desejados:

```env
APP_BASE_DOMAIN="camara.fibran1.tech"

# Canal 1 (Opcional): Webhook compatível com Discord / Slack / n8n / WhatsApp gateway
ALERT_WEBHOOK_URL="https://seu-webhook.exemplo.com/..."

# Canal 2 (Opcional): Bot do Telegram
TELEGRAM_BOT_TOKEN="123456789:seu-token-do-botfather"
TELEGRAM_CHAT_ID="-1001234567890"

# Limites opcionais (%)
DISK_THRESHOLD=85
RAM_THRESHOLD=85
```

> As mesmas variáveis (`ALERT_WEBHOOK_URL`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`) também são reutilizadas pelo `infra/backup/backup.sh` em caso de falha do backup diário.

## 3. Instalação do Cron (a cada 5 minutos)
Na VPS, dentro de `/opt/camara-digital-saas`, execute como `root`:

```bash
bash infra/monitoring/install-watchdog.sh
```

Esse comando é idempotente: ajusta permissões, cria `/var/log/camara-watchdog.log` e instala a tarefa no `crontab` do `root`.

## 4. Teste Manual e Leitura de Logs
Execute manualmente para confirmar que todas as verificações retornam `OK`:

```bash
ENV_FILE=/opt/camara-digital-saas/.env bash /opt/camara-digital-saas/infra/monitoring/watchdog.sh
tail -n 30 /var/log/camara-watchdog.log
```

## 5. Monitoramento Externo Recomendado (UptimeRobot)
Para monitoramento de disponibilidade fora da VPS:
- **Tipo:** `HTTP(s) - Keyword`
- **URL:** `https://camara.fibran1.tech/api/health`
- **Intervalo:** `5 minutes`
- **Keyword (Exists):** `"status":"ok"`
- **Alert Contacts:** E-mail / Telegram / WhatsApp da equipe técnica.
