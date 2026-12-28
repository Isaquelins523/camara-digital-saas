#!/usr/bin/env bash
set -euo pipefail
umask 077

# ==============================================================================
# Backup Automático Diário — Câmara Digital SaaS (PostgreSQL + Uploads)
# ==============================================================================

ENV_FILE="${ENV_FILE:-/opt/camara-digital-saas/.env}"
BACKUP_ROOT="${BACKUP_ROOT:-/opt/camara-backups}"
DAILY_DIR="${BACKUP_ROOT}/daily"
WEEKLY_DIR="${BACKUP_ROOT}/weekly"
LOG_FILE="${BACKUP_LOG_FILE:-/var/log/camara-backup.log}"
PG_CONTAINER="${PG_CONTAINER:-camara-postgres}"
UPLOADS_VOLUME="${UPLOADS_VOLUME:-camara_uploads_prod}"
DAILY_RETENTION="${DAILY_RETENTION:-14}"
WEEKLY_RETENTION="${WEEKLY_RETENTION:-4}"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$(dirname "$LOG_FILE")"
touch "$LOG_FILE"
chmod 640 "$LOG_FILE" || true

# Redireciona stdout/stderr para LOG_FILE apenas se ainda não estiver redirecionado para ele
CURRENT_STDOUT_REAL="$(readlink -f /proc/$$/fd/1 2>/dev/null || true)"
TARGET_LOG_REAL="$(readlink -f "$LOG_FILE" 2>/dev/null || true)"
if [[ -n "$TARGET_LOG_REAL" && "$CURRENT_STDOUT_REAL" != "$TARGET_LOG_REAL" ]]; then
  exec > >(tee -a "$LOG_FILE") 2>&1
fi

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

json_escape() {
  local s="${1:-}"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s" | LC_ALL=C tr -d '\000-\037'
}

json_string_or_null() {
  local val="${1:-}"
  if [[ -z "$val" ]]; then
    printf 'null'
  else
    printf '"%s"' "$(json_escape "$val")"
  fi
}

json_number_or_null() {
  local val="${1:-}"
  if [[ "$val" =~ ^[0-9]+(\.[0-9]+)?$ ]]; then
    printf '%s' "$val"
  else
    printf 'null'
  fi
}

send_backup_alert() {
  local title="${1:-Alerta de Backup}"
  local details="${2:-Falha desconhecida no backup}"
  local full_text
  full_text="${title}
Host: $(hostname 2>/dev/null || echo 'vps')
Data: $(date -u '+%Y-%m-%dT%H:%M:%SZ')
Detalhes: ${details}"

  if ! command -v curl >/dev/null 2>&1; then
    log "AVISO: curl não encontrado; não foi possível enviar alerta externo."
    return 0
  fi

  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    local escaped_text
    escaped_text="$(json_escape "$full_text")"
    local webhook_payload
    webhook_payload="{\"content\":\"${escaped_text}\",\"text\":\"${escaped_text}\"}"
    curl -fsS --max-time 8 \
      -H "Content-Type: application/json" \
      -d "$webhook_payload" \
      "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || log "AVISO: Falha ao enviar alerta para ALERT_WEBHOOK_URL."
  fi

  if [[ -n "${TELEGRAM_BOT_TOKEN:-}" && -n "${TELEGRAM_CHAT_ID:-}" ]]; then
    local escaped_tg_text escaped_chat_id tg_payload
    escaped_tg_text="$(json_escape "$full_text")"
    escaped_chat_id="$(json_escape "$TELEGRAM_CHAT_ID")"
    tg_payload="{\"chat_id\":\"${escaped_chat_id}\",\"text\":\"${escaped_tg_text}\"}"
    curl -fsS --max-time 8 \
      -H "Content-Type: application/json" \
      -d "$tg_payload" \
      "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" >/dev/null 2>&1 || log "AVISO: Falha ao enviar alerta para Telegram."
  fi
}

write_backup_status_json() {
  local status="$1"
  local dump_file="${2:-}"
  local uploads_file="${3:-}"
  local dump_size_mb="${4:-}"
  local uploads_size_mb="${5:-}"
  local sha256="${6:-}"
  local message="${7:-}"
  local finished_at
  finished_at="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"

  local payload
  payload=$(printf '{"status":"%s","finishedAt":"%s","dumpFile":%s,"uploadsFile":%s,"dumpSizeMb":%s,"uploadsSizeMb":%s,"sha256":%s,"message":%s}' \
    "$(json_escape "$status")" \
    "$(json_escape "$finished_at")" \
    "$(json_string_or_null "$dump_file")" \
    "$(json_string_or_null "$uploads_file")" \
    "$(json_number_or_null "$dump_size_mb")" \
    "$(json_number_or_null "$uploads_size_mb")" \
    "$(json_string_or_null "$sha256")" \
    "$(json_string_or_null "$message")")

  docker run --rm \
    -e STATUS_JSON="$payload" \
    -v "${UPLOADS_VOLUME}:/uploads" \
    alpine sh -c '
      set -eu
      mkdir -p /uploads/.system
      printf "%s\n" "$STATUS_JSON" > /uploads/.system/last-backup.json.tmp
      mv -f /uploads/.system/last-backup.json.tmp /uploads/.system/last-backup.json
      chmod 755 /uploads/.system
      chmod 644 /uploads/.system/last-backup.json
      chown -R 1001:1001 /uploads/.system
    '
}

load_env_file() {
  local file="$1"
  if [[ ! -f "$file" ]]; then
    log "ERRO: Arquivo .env não encontrado em $file"
    exit 1
  fi
  set -a
  # shellcheck disable=SC1090
  source <(tr -d '\r' < "$file")
  set +a
}

BACKUP_SUCCESS=0
CLEANUP_RAN=0
CURRENT_STEP="inicializacao"
PG_DUMP_TMP=""
UPLOADS_TAR_TMP=""
PG_DUMP_FILE=""
UPLOADS_TAR_FILE=""

cleanup() {
  local exit_code=$?
  if [[ "$CLEANUP_RAN" -eq 1 ]]; then
    return 0
  fi
  CLEANUP_RAN=1

  if [[ "$BACKUP_SUCCESS" -ne 1 ]]; then
    log "ERRO: Backup falhou na etapa '${CURRENT_STEP}' (código ${exit_code}). Removendo artefatos parciais..."
    rm -f \
      ${PG_DUMP_TMP:+"$PG_DUMP_TMP"} \
      ${UPLOADS_TAR_TMP:+"$UPLOADS_TAR_TMP"} \
      ${PG_DUMP_FILE:+"$PG_DUMP_FILE"} \
      ${PG_DUMP_FILE:+"${PG_DUMP_FILE}.sha256"} \
      ${UPLOADS_TAR_FILE:+"$UPLOADS_TAR_FILE"} \
      ${UPLOADS_TAR_FILE:+"${UPLOADS_TAR_FILE}.sha256"}
  fi

  if [[ "$exit_code" -ne 0 || "$BACKUP_SUCCESS" -ne 1 ]]; then
    local fail_msg="Backup falhou na etapa '${CURRENT_STEP}' (código ${exit_code})."
    if [[ "$BACKUP_SUCCESS" -eq 1 ]]; then
      fail_msg="${fail_msg} Backups locais foram preservados."
    fi

    if command -v docker >/dev/null 2>&1 && docker volume inspect "$UPLOADS_VOLUME" >/dev/null 2>&1; then
      local dump_name=""
      local uploads_name=""
      if [[ "$BACKUP_SUCCESS" -eq 1 ]]; then
        dump_name="${PG_DUMP_FILE:+$(basename "$PG_DUMP_FILE")}"
        uploads_name="${UPLOADS_TAR_FILE:+$(basename "$UPLOADS_TAR_FILE")}"
      fi
      write_backup_status_json "ERROR" "$dump_name" "$uploads_name" "" "" "" "$fail_msg" || true
    fi

    send_backup_alert "ALERTA DE BACKUP — Câmara Digital SaaS" "$fail_msg" || true
  fi
}
trap cleanup EXIT

log "=== Iniciando rotina de backup da Câmara Digital SaaS ==="

CURRENT_STEP="carregar_env"
load_env_file "$ENV_FILE"

CURRENT_STEP="validar_docker_e_volume"
if ! command -v docker >/dev/null 2>&1; then
  log "ERRO: docker não encontrado no PATH."
  exit 1
fi

if ! docker volume inspect "$UPLOADS_VOLUME" >/dev/null 2>&1; then
  log "ERRO: Volume Docker '${UPLOADS_VOLUME}' não encontrado. Abortando para evitar backup vazio."
  exit 1
fi

if [[ "$(docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null || echo false)" != "true" ]]; then
  log "ERRO: Container '${PG_CONTAINER}' não está em execução."
  exit 1
fi

TS="$(date '+%Y%m%d-%H%M%S')"
PG_DUMP_FILE="${DAILY_DIR}/pg-${TS}.dump"
PG_DUMP_TMP="${PG_DUMP_FILE}.tmp"
UPLOADS_TAR_FILE="${DAILY_DIR}/uploads-${TS}.tar.gz"
UPLOADS_TAR_TMP="${UPLOADS_TAR_FILE}.tmp"

CURRENT_STEP="pg_dump"
log "1/5 Executando pg_dump custom no container ${PG_CONTAINER}..."
docker exec "$PG_CONTAINER" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "${POSTGRES_USER:-camara}" -d "${POSTGRES_DB:-camara_digital}" --format=custom' > "$PG_DUMP_TMP"

CURRENT_STEP="pg_restore_list"
log "2/5 Validando integridade do dump PostgreSQL com pg_restore --list..."
docker exec -i "$PG_CONTAINER" pg_restore --list < "$PG_DUMP_TMP" >/dev/null
mv "$PG_DUMP_TMP" "$PG_DUMP_FILE"
PG_DUMP_TMP=""

CURRENT_STEP="uploads_tar"
log "3/5 Compactando volume de uploads (${UPLOADS_VOLUME})..."
docker run --rm \
  -v "${UPLOADS_VOLUME}:/source:ro" \
  -v "${DAILY_DIR}:/backup" \
  alpine tar -czf "/backup/$(basename "$UPLOADS_TAR_TMP")" -C /source .

tar -tzf "$UPLOADS_TAR_TMP" >/dev/null
mv "$UPLOADS_TAR_TMP" "$UPLOADS_TAR_FILE"
UPLOADS_TAR_TMP=""

CURRENT_STEP="sha256"
log "4/5 Gerando e validando checksums SHA-256..."
(
  cd "$DAILY_DIR"
  sha256sum "$(basename "$PG_DUMP_FILE")" > "$(basename "$PG_DUMP_FILE").sha256"
  sha256sum -c "$(basename "$PG_DUMP_FILE").sha256"
  sha256sum "$(basename "$UPLOADS_TAR_FILE")" > "$(basename "$UPLOADS_TAR_FILE").sha256"
  sha256sum -c "$(basename "$UPLOADS_TAR_FILE").sha256"
)

# Backup semanal aos domingos (dia da semana = 7)
if [[ "$(date '+%u')" -eq 7 ]]; then
  log "Domingo detectado: promovendo cópia para backup semanal (${WEEKLY_DIR})..."
  cp -p "$PG_DUMP_FILE" "${PG_DUMP_FILE}.sha256" "$WEEKLY_DIR/"
  cp -p "$UPLOADS_TAR_FILE" "${UPLOADS_TAR_FILE}.sha256" "$WEEKLY_DIR/"
fi

prune_pattern() {
  local dir="$1"
  local pattern="$2"
  local keep="$3"
  local start_line=$((keep + 1))
  local old_file

  while IFS= read -r old_file; do
    [[ -z "$old_file" ]] && continue
    rm -f "$old_file" "${old_file}.sha256"
    log "Retenção: removido backup antigo $(basename "$old_file")"
  done < <(ls -1t "${dir}"/${pattern} 2>/dev/null | tail -n +"${start_line}" || true)
}

CURRENT_STEP="retencao"
log "5/5 Aplicando política de retenção (${DAILY_RETENTION} diários / ${WEEKLY_RETENTION} semanais)..."
prune_pattern "$DAILY_DIR" "pg-*.dump" "$DAILY_RETENTION"
prune_pattern "$DAILY_DIR" "uploads-*.tar.gz" "$DAILY_RETENTION"
prune_pattern "$WEEKLY_DIR" "pg-*.dump" "$WEEKLY_RETENTION"
prune_pattern "$WEEKLY_DIR" "uploads-*.tar.gz" "$WEEKLY_RETENTION"

# Artefatos locais já validados (SHA-256 + integridade) e retidos: falhas de rede no rclone não devem removê-los.
BACKUP_SUCCESS=1

STATUS_MESSAGE="Backup diário validado com sucesso (SHA-256 + pg_restore --list)."

if [[ -n "${RCLONE_REMOTE:-}" ]]; then
  CURRENT_STEP="rclone_sync"
  if ! command -v rclone >/dev/null 2>&1; then
    log "ERRO: RCLONE_REMOTE definido (${RCLONE_REMOTE}), mas rclone não está instalado (backups locais preservados em ${BACKUP_ROOT})."
    exit 1
  fi
  log "Sincronizando backups offsite para ${RCLONE_REMOTE}..."
  if ! rclone sync "$BACKUP_ROOT" "$RCLONE_REMOTE"; then
    log "ERRO: Falha na sincronização offsite para ${RCLONE_REMOTE} (backups locais preservados em ${BACKUP_ROOT})."
    exit 1
  fi
  log "Sincronização offsite concluída."
  STATUS_MESSAGE="Backup diário validado e sincronizado com ${RCLONE_REMOTE}."
else
  log "RCLONE_REMOTE não configurado; mantendo backup apenas local em ${BACKUP_ROOT}."
fi

CURRENT_STEP="gravar_status_json"
DUMP_BYTES="$(wc -c < "$PG_DUMP_FILE" | tr -d '[:space:]')"
UPLOADS_BYTES="$(wc -c < "$UPLOADS_TAR_FILE" | tr -d '[:space:]')"
DUMP_SIZE_MB="$(LC_ALL=C awk -v b="$DUMP_BYTES" 'BEGIN { printf "%.2f", b / 1048576 }')"
UPLOADS_SIZE_MB="$(LC_ALL=C awk -v b="$UPLOADS_BYTES" 'BEGIN { printf "%.2f", b / 1048576 }')"
PG_SHA256="$(awk '{print $1}' "${PG_DUMP_FILE}.sha256" | tr -d '[:space:]')"

write_backup_status_json \
  "OK" \
  "$(basename "$PG_DUMP_FILE")" \
  "$(basename "$UPLOADS_TAR_FILE")" \
  "$DUMP_SIZE_MB" \
  "$UPLOADS_SIZE_MB" \
  "$PG_SHA256" \
  "$STATUS_MESSAGE"

log "Status persistido no volume ${UPLOADS_VOLUME} (.system/last-backup.json)."
log "=== Backup concluído com sucesso: $(basename "$PG_DUMP_FILE") | $(basename "$UPLOADS_TAR_FILE") ==="
