#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Instalador Idempotente do Watchdog (Cron a cada 5 minutos)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WATCHDOG_SCRIPT="${SCRIPT_DIR}/watchdog.sh"
LOG_FILE="/var/log/camara-watchdog.log"
CRON_ENTRY="*/5 * * * * /opt/camara-digital-saas/infra/monitoring/watchdog.sh >> /var/log/camara-watchdog.log 2>&1"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERRO: Execute este script como root (ou via sudo)." >&2
  exit 1
fi

if [[ ! -f "$WATCHDOG_SCRIPT" ]]; then
  echo "ERRO: Script watchdog.sh não encontrado em ${SCRIPT_DIR}." >&2
  exit 1
fi

chmod +x "$WATCHDOG_SCRIPT" "${SCRIPT_DIR}/install-watchdog.sh"

mkdir -p "$(dirname "$LOG_FILE")"
touch "$LOG_FILE"
chmod 640 "$LOG_FILE"

EXISTING_CRONTAB="$(crontab -l 2>/dev/null || true)"
FILTERED_CRONTAB="$(printf '%s\n' "$EXISTING_CRONTAB" | grep -v '/infra/monitoring/watchdog.sh' || true)"

{
  if [[ -n "$FILTERED_CRONTAB" ]]; then
    printf '%s\n' "$FILTERED_CRONTAB"
  fi
  printf '%s\n' "$CRON_ENTRY"
} | crontab -

echo "Cron do watchdog configurado com sucesso:"
crontab -l | grep '/infra/monitoring/watchdog.sh'
