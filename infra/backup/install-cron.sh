#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Instalador Idempotente do Cron Diário de Backup (03:00)
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_SCRIPT="${SCRIPT_DIR}/backup.sh"
RESTORE_SCRIPT="${SCRIPT_DIR}/restore.sh"
LOG_FILE="/var/log/camara-backup.log"
BACKUP_ROOT="/opt/camara-backups"
CRON_ENTRY="0 3 * * * /opt/camara-digital-saas/infra/backup/backup.sh >> /var/log/camara-backup.log 2>&1"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERRO: Execute este script como root (ou via sudo)." >&2
  exit 1
fi

if [[ ! -f "$BACKUP_SCRIPT" || ! -f "$RESTORE_SCRIPT" ]]; then
  echo "ERRO: Scripts backup.sh / restore.sh não encontrados em ${SCRIPT_DIR}." >&2
  exit 1
fi

chmod +x "$BACKUP_SCRIPT" "$RESTORE_SCRIPT" "${SCRIPT_DIR}/install-cron.sh"

mkdir -p "${BACKUP_ROOT}/daily" "${BACKUP_ROOT}/weekly" "$(dirname "$LOG_FILE")"
chmod 700 "$BACKUP_ROOT" "${BACKUP_ROOT}/daily" "${BACKUP_ROOT}/weekly"
touch "$LOG_FILE"
chmod 640 "$LOG_FILE"

EXISTING_CRONTAB="$(crontab -l 2>/dev/null || true)"
FILTERED_CRONTAB="$(printf '%s\n' "$EXISTING_CRONTAB" | grep -v '/infra/backup/backup.sh' || true)"

{
  if [[ -n "$FILTERED_CRONTAB" ]]; then
    printf '%s\n' "$FILTERED_CRONTAB"
  fi
  printf '%s\n' "$CRON_ENTRY"
} | crontab -

echo "Cron de backup configurado com sucesso:"
crontab -l | grep '/infra/backup/backup.sh'
