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
PG_DUMP_TMP=""
UPLOADS_TAR_TMP=""
PG_DUMP_FILE=""
UPLOADS_TAR_FILE=""

cleanup() {
  local exit_code=$?
  if [[ "$BACKUP_SUCCESS" -ne 1 ]]; then
    log "ERRO: Backup falhou (código ${exit_code}). Removendo artefatos parciais..."
    rm -f \
      ${PG_DUMP_TMP:+"$PG_DUMP_TMP"} \
      ${UPLOADS_TAR_TMP:+"$UPLOADS_TAR_TMP"} \
      ${PG_DUMP_FILE:+"$PG_DUMP_FILE"} \
      ${PG_DUMP_FILE:+"${PG_DUMP_FILE}.sha256"} \
      ${UPLOADS_TAR_FILE:+"$UPLOADS_TAR_FILE"} \
      ${UPLOADS_TAR_FILE:+"${UPLOADS_TAR_FILE}.sha256"}
  fi
}
trap cleanup EXIT ERR

log "=== Iniciando rotina de backup da Câmara Digital SaaS ==="

load_env_file "$ENV_FILE"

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

log "1/5 Executando pg_dump custom no container ${PG_CONTAINER}..."
docker exec "$PG_CONTAINER" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -U "${POSTGRES_USER:-camara}" -d "${POSTGRES_DB:-camara_digital}" --format=custom' > "$PG_DUMP_TMP"

log "2/5 Validando integridade do dump PostgreSQL com pg_restore --list..."
docker exec -i "$PG_CONTAINER" pg_restore --list < "$PG_DUMP_TMP" >/dev/null
mv "$PG_DUMP_TMP" "$PG_DUMP_FILE"
PG_DUMP_TMP=""

log "3/5 Compactando volume de uploads (${UPLOADS_VOLUME})..."
docker run --rm \
  -v "${UPLOADS_VOLUME}:/source:ro" \
  -v "${DAILY_DIR}:/backup" \
  alpine tar -czf "/backup/$(basename "$UPLOADS_TAR_TMP")" -C /source .

tar -tzf "$UPLOADS_TAR_TMP" >/dev/null
mv "$UPLOADS_TAR_TMP" "$UPLOADS_TAR_FILE"
UPLOADS_TAR_TMP=""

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

log "5/5 Aplicando política de retenção (${DAILY_RETENTION} diários / ${WEEKLY_RETENTION} semanais)..."
prune_pattern "$DAILY_DIR" "pg-*.dump" "$DAILY_RETENTION"
prune_pattern "$DAILY_DIR" "uploads-*.tar.gz" "$DAILY_RETENTION"
prune_pattern "$WEEKLY_DIR" "pg-*.dump" "$WEEKLY_RETENTION"
prune_pattern "$WEEKLY_DIR" "uploads-*.tar.gz" "$WEEKLY_RETENTION"

# Artefatos locais já validados (SHA-256 + integridade) e retidos: falhas de rede no rclone não devem removê-los.
BACKUP_SUCCESS=1

if [[ -n "${RCLONE_REMOTE:-}" ]]; then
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
else
  log "RCLONE_REMOTE não configurado; mantendo backup apenas local em ${BACKUP_ROOT}."
fi

log "=== Backup concluído com sucesso: $(basename "$PG_DUMP_FILE") | $(basename "$UPLOADS_TAR_FILE") ==="
