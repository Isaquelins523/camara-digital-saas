#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Deploy & Verificação Completa em 1 Comando — Câmara Digital SaaS (VPS KVM 2)
# Execução sem prompts interativos em /opt/camara-digital-saas
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "$REPO_DIR"

ENV_FILE="${ENV_FILE:-${REPO_DIR}/.env}"
COMPOSE_FILE="infra/docker-compose.prod.yml"

GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

step() {
  printf "\n${BLUE}==> %s${NC}\n" "$*"
}

ok() {
  printf "${GREEN}[OK]${NC} %s\n" "$*"
}

fail() {
  printf "${RED}[ERRO]${NC} %s\n" "$*" >&2
  exit 1
}

if [[ ! -f "$ENV_FILE" ]]; then
  fail "Arquivo .env não encontrado em ${ENV_FILE}."
fi

set -a
# shellcheck disable=SC1090
source <(tr -d '\r' < "$ENV_FILE")
set +a

APP_BASE_DOMAIN="${APP_BASE_DOMAIN:-camara.fibran1.tech}"
UPLOADS_VOLUME="${UPLOADS_VOLUME:-camara_uploads_prod}"

wait_for_healthy() {
  local container="$1"
  local timeout="${2:-90}"
  local elapsed=0
  local status=""

  while [[ "$elapsed" -lt "$timeout" ]]; do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container" 2>/dev/null || echo "missing")"
    if [[ "$status" == "healthy" ]]; then
      ok "Container '${container}' saudável (${elapsed}s)."
      return 0
    fi
    sleep 3
    elapsed=$((elapsed + 3))
  done

  printf "${YELLOW}Últimos logs de ${container}:${NC}\n" >&2
  docker logs --tail 30 "$container" >&2 || true
  fail "Timeout (${timeout}s) aguardando '${container}' ficar healthy (último estado: ${status})."
}

step "1/8 Atualizando código-fonte (git pull origin main)..."
git pull origin main
ok "Repositório atualizado."

step "2/8 Reconstruindo e reiniciando serviço camara-web..."
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --build --no-deps camara-web
ok "Container camara-web atualizado."

step "3/8 Reconstruindo camara-tools e sincronizando schema Prisma (prisma db push)..."
docker compose --profile tools --env-file "$ENV_FILE" -f "$COMPOSE_FILE" build camara-tools
docker compose --profile tools --env-file "$ENV_FILE" -f "$COMPOSE_FILE" run --rm camara-tools npx prisma db push
ok "Schema PostgreSQL sincronizado com sucesso."

step "4/8 Aguardando saúde dos containers (máx 90s) e validando portas fechadas..."
wait_for_healthy "camara-postgres" 90
wait_for_healthy "camara-web" 90

for container in camara-web camara-postgres; do
  exposed_ports="$(docker port "$container" 2>/dev/null || true)"
  if [[ -n "$exposed_ports" ]] && printf '%s\n' "$exposed_ports" | grep -qE '(:80|:443|:5432)\b'; then
    fail "Porta proibida exposta no host para '${container}': ${exposed_ports}"
  fi
done
ok "Portas 80, 443 e 5432 confirmadas NÃO expostas no host pelo stack da Câmara."

step "5/8 Instalando cron de backup e executando backup verificado..."
bash infra/backup/install-cron.sh
ENV_FILE="$ENV_FILE" bash infra/backup/backup.sh

backup_status_json="$(docker run --rm -v "${UPLOADS_VOLUME}:/uploads:ro" alpine cat /uploads/.system/last-backup.json 2>/dev/null || true)"
if [[ -z "$backup_status_json" ]] || ! printf '%s' "$backup_status_json" | grep -qE '"status"[[:space:]]*:[[:space:]]*"OK"'; then
  fail "Arquivo .system/last-backup.json ausente ou sem status OK: ${backup_status_json}"
fi
ok "Backup diário executado e status 'OK' gravado em .system/last-backup.json."

step "6/8 Instalando Watchdog (5 min) e executando checagem inicial..."
bash infra/monitoring/install-watchdog.sh
ENV_FILE="$ENV_FILE" bash infra/monitoring/watchdog.sh
ok "Watchdog instalado e validado sem falhas."

step "7/8 Validando resposta HTTP, JSON e headers de segurança em https://${APP_BASE_DOMAIN}/api/health..."
health_headers="$(curl -fsSI --max-time 10 "https://${APP_BASE_DOMAIN}/api/health")"
health_body="$(curl -fsS --max-time 10 "https://${APP_BASE_DOMAIN}/api/health")"

if ! printf '%s\n' "$health_headers" | grep -qiE '^HTTP/[0-9.]+\s+200\b'; then
  fail "Resposta HTTP diferente de 200 em /api/health."
fi
if ! printf '%s\n' "$health_headers" | grep -qiE '^x-request-id:'; then
  fail "Header obrigatório x-request-id ausente em /api/health."
fi
if ! printf '%s\n' "$health_headers" | grep -qiE '^content-security-policy:'; then
  fail "Header obrigatório content-security-policy ausente em /api/health."
fi
if ! printf '%s\n' "$health_headers" | grep -qiE '^permissions-policy:'; then
  fail "Header obrigatório permissions-policy ausente em /api/health."
fi
if ! printf '%s' "$health_body" | grep -qE '"status"[[:space:]]*:[[:space:]]*"ok"'; then
  fail "Payload JSON de /api/health não retornou status ok: ${health_body}"
fi
ok "Endpoint público /api/health retornando HTTP 200, JSON ok e headers de segurança."

step "8/8 Resumo Final de Go-Live"
printf "${GREEN}========================================================================${NC}\n"
printf "${GREEN}  GO-LIVE CONFIRMADO: 100%% OPERACIONAL EM PRODUÇÃO${NC}\n"
printf "${GREEN}========================================================================${NC}\n"
printf "  Domínio HTTPS      : https://%s\n" "$APP_BASE_DOMAIN"
printf "  Healthcheck        : https://%s/api/health (HTTP 200 + x-request-id + CSP)\n" "$APP_BASE_DOMAIN"
printf "  Containers         : camara-web (healthy) | camara-postgres (healthy)\n"
printf "  Portas 80/443/5432 : Isoladas do host (sem conflito com fibran1-caddy)\n"
printf "  Backup Diário      : Cron 03:00 ativo | .system/last-backup.json = OK\n"
printf "  Watchdog           : Cron */5 ativo | Estado inicial = OK\n"
printf "${GREEN}========================================================================${NC}\n"
