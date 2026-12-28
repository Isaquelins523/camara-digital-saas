#!/usr/bin/env bash
set -euo pipefail
umask 077

# ==============================================================================
# Restauração Segura — Câmara Digital SaaS (PostgreSQL + Volume de Uploads)
# ==============================================================================

if [[ $# -ne 2 ]]; then
  echo "Uso: $0 <caminho-pg-YYYYMMDD-HHMMSS.dump> <caminho-uploads-YYYYMMDD-HHMMSS.tar.gz>" >&2
  exit 1
fi

PG_DUMP_FILE="$1"
UPLOADS_TAR="$2"

ENV_FILE="${ENV_FILE:-/opt/camara-digital-saas/.env}"
PG_CONTAINER="${PG_CONTAINER:-camara-postgres}"
WEB_CONTAINER="${WEB_CONTAINER:-camara-web}"
UPLOADS_VOLUME="${UPLOADS_VOLUME:-camara_uploads_prod}"

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source <(tr -d '\r' < "$ENV_FILE")
  set +a
fi

if [[ ! -s "$PG_DUMP_FILE" ]]; then
  log "ERRO: Arquivo dump PostgreSQL inválido ou ausente: $PG_DUMP_FILE"
  exit 1
fi

if [[ ! -s "$UPLOADS_TAR" ]]; then
  log "ERRO: Arquivo tar.gz de uploads inválido ou ausente: $UPLOADS_TAR"
  exit 1
fi

if [[ ! -f "${PG_DUMP_FILE}.sha256" ]]; then
  log "ERRO: Arquivo de checksum obrigatório ausente: ${PG_DUMP_FILE}.sha256"
  exit 1
fi

if [[ ! -f "${UPLOADS_TAR}.sha256" ]]; then
  log "ERRO: Arquivo de checksum obrigatório ausente: ${UPLOADS_TAR}.sha256"
  exit 1
fi

if ! docker volume inspect "$UPLOADS_VOLUME" >/dev/null 2>&1; then
  log "ERRO: Volume Docker '${UPLOADS_VOLUME}' não encontrado."
  exit 1
fi

if [[ "$(docker inspect -f '{{.State.Running}}' "$PG_CONTAINER" 2>/dev/null || echo false)" != "true" ]]; then
  log "ERRO: Container '${PG_CONTAINER}' não está em execução."
  exit 1
fi

log "1/4 Validando checksums SHA-256 antes de qualquer alteração..."
(
  cd "$(dirname "$PG_DUMP_FILE")"
  sha256sum -c "$(basename "$PG_DUMP_FILE").sha256"
)
(
  cd "$(dirname "$UPLOADS_TAR")"
  sha256sum -c "$(basename "$UPLOADS_TAR").sha256"
)

log "2/4 Validando integridade estrutural do dump e do arquivo tar.gz..."
docker exec -i "$PG_CONTAINER" pg_restore --list < "$PG_DUMP_FILE" >/dev/null
tar -tzf "$UPLOADS_TAR" >/dev/null

echo ""
echo "ATENÇÃO: Esta operação irá SOBRESCREVER o banco PostgreSQL e o volume '${UPLOADS_VOLUME}'."
echo "  - Dump PostgreSQL: $PG_DUMP_FILE"
echo "  - Uploads tar.gz : $UPLOADS_TAR"
echo ""
read -r -p "Digite exatamente RESTAURAR para confirmar: " CONFIRM
if [[ "$CONFIRM" != "RESTAURAR" ]]; then
  log "Restauração cancelada pelo operador."
  exit 1
fi

WEB_WAS_RUNNING=0
if [[ "$(docker inspect -f '{{.State.Running}}' "$WEB_CONTAINER" 2>/dev/null || echo false)" == "true" ]]; then
  WEB_WAS_RUNNING=1
  log "3/4 Parando container ${WEB_CONTAINER} para liberar conexões..."
  docker stop "$WEB_CONTAINER" >/dev/null
fi

restart_web_on_exit() {
  if [[ "$WEB_WAS_RUNNING" -eq 1 ]]; then
    if [[ "$(docker inspect -f '{{.State.Running}}' "$WEB_CONTAINER" 2>/dev/null || echo false)" != "true" ]]; then
      log "Reiniciando container ${WEB_CONTAINER}..."
      docker start "$WEB_CONTAINER" >/dev/null || true
    fi
  fi
}
trap restart_web_on_exit EXIT

log "Restaurando banco PostgreSQL em ${PG_CONTAINER}..."
docker exec -i "$PG_CONTAINER" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" pg_restore -U "${POSTGRES_USER:-camara}" -d "${POSTGRES_DB:-camara_digital}" --clean --if-exists --no-owner --no-privileges' < "$PG_DUMP_FILE"

log "Restaurando arquivos no volume ${UPLOADS_VOLUME}..."
TAR_DIR="$(cd "$(dirname "$UPLOADS_TAR")" && pwd)"
TAR_NAME="$(basename "$UPLOADS_TAR")"
docker run --rm -i \
  -v "${UPLOADS_VOLUME}:/target" \
  -v "${TAR_DIR}:/backup:ro" \
  alpine sh -c 'rm -rf /target/* /target/.[!.]* /target/..?* 2>/dev/null || true; tar -xzf "/backup/$1" -C /target && chown -R 1001:1001 /target' _ "$TAR_NAME"

log "4/4 Iniciando container ${WEB_CONTAINER}..."
docker start "$WEB_CONTAINER" >/dev/null

log "=== Restauração concluída com sucesso ==="
