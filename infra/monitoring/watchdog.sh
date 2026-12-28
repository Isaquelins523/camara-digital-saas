#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Watchdog Leve de Produção — Câmara Digital SaaS (Hostinger VPS KVM 2)
# Checa /api/health, containers Docker, disco (/) e RAM (MemAvailable).
# Máquina de estados anti-spam em /tmp/camara-watchdog.state (1x FAIL, 1x OK).
# ==============================================================================

ENV_FILE="${ENV_FILE:-/opt/camara-digital-saas/.env}"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source <(tr -d '\r' < "$ENV_FILE")
  set +a
fi

APP_BASE_DOMAIN="${APP_BASE_DOMAIN:-camara.fibran1.tech}"
HEALTH_URL="${HEALTH_URL:-https://${APP_BASE_DOMAIN}/api/health}"
STATE_FILE="${WATCHDOG_STATE_FILE:-/tmp/camara-watchdog.state}"
DISK_THRESHOLD="${DISK_THRESHOLD:-85}"
RAM_THRESHOLD="${RAM_THRESHOLD:-85}"
CONTAINERS=("camara-web" "camara-postgres" "fibran1-caddy")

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

send_notification() {
  local title="$1"
  local body="$2"
  local full_text
  full_text="${title}
Domínio: ${APP_BASE_DOMAIN}
Host: $(hostname 2>/dev/null || echo 'vps')
Data: $(date -u '+%Y-%m-%dT%H:%M:%SZ')
${body}"

  if ! command -v curl >/dev/null 2>&1; then
    log "AVISO: curl não encontrado; notificação externa ignorada."
    return 0
  fi

  if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    local escaped_text webhook_payload
    escaped_text="$(json_escape "$full_text")"
    webhook_payload="{\"content\":\"${escaped_text}\",\"text\":\"${escaped_text}\"}"
    curl -fsS --max-time 8 \
      -H "Content-Type: application/json" \
      -d "$webhook_payload" \
      "$ALERT_WEBHOOK_URL" >/dev/null 2>&1 || log "AVISO: Falha ao enviar notificação para ALERT_WEBHOOK_URL."
  fi

  if [[ -n "${TELEGRAM_BOT_TOKEN:-}" && -n "${TELEGRAM_CHAT_ID:-}" ]]; then
    local escaped_tg_text escaped_chat_id tg_payload
    escaped_tg_text="$(json_escape "$full_text")"
    escaped_chat_id="$(json_escape "$TELEGRAM_CHAT_ID")"
    tg_payload="{\"chat_id\":\"${escaped_chat_id}\",\"text\":\"${escaped_tg_text}\"}"
    curl -fsS --max-time 8 \
      -H "Content-Type: application/json" \
      -d "$tg_payload" \
      "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" >/dev/null 2>&1 || log "AVISO: Falha ao enviar notificação para Telegram."
  fi
}

FAILURES=()
DISK_PCT="?"
RAM_PCT="?"

# 1. Endpoint HTTPS /api/health
if command -v curl >/dev/null 2>&1; then
  health_response=""
  if ! health_response="$(curl -fsS --max-time 8 "$HEALTH_URL" 2>&1)"; then
    FAILURES+=("Endpoint ${HEALTH_URL} indisponível: ${health_response}")
  elif ! printf '%s' "$health_response" | grep -qE '"status"[[:space:]]*:[[:space:]]*"ok"'; then
    FAILURES+=("Endpoint ${HEALTH_URL} não retornou status ok.")
  fi
else
  FAILURES+=("Comando curl não encontrado para testar ${HEALTH_URL}.")
fi

# 2. Containers Docker essenciais
if command -v docker >/dev/null 2>&1; then
  for container in "${CONTAINERS[@]}"; do
    running="$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null || echo "missing")"
    if [[ "$running" != "true" ]]; then
      FAILURES+=("Container '${container}' fora do ar (Running=${running}).")
      continue
    fi

    health_status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container" 2>/dev/null || echo "unknown")"
    if [[ "$health_status" != "none" && "$health_status" != "healthy" ]]; then
      FAILURES+=("Container '${container}' não saudável (Health=${health_status}).")
    fi
  done
else
  FAILURES+=("Comando docker não encontrado no PATH.")
fi

# 3. Disco raiz (/)
if disk_val="$(LC_ALL=C df -P / 2>/dev/null | awk 'NR==2 { gsub(/%/, "", $5); print $5 }')" && [[ "$disk_val" =~ ^[0-9]+$ ]]; then
  DISK_PCT="$disk_val"
  if [[ "$DISK_PCT" -ge "$DISK_THRESHOLD" ]]; then
    FAILURES+=("Uso de disco em '/' atingiu ${DISK_PCT}% (limite: ${DISK_THRESHOLD}%).")
  fi
else
  FAILURES+=("Não foi possível ler o uso de disco em '/'.")
fi

# 4. Memória RAM via /proc/meminfo (MemAvailable evita falso positivo de page cache)
ram_val=""
if [[ -r /proc/meminfo ]]; then
  ram_val="$(LC_ALL=C awk '
    /^MemTotal:/ { total=$2 }
    /^MemAvailable:/ { avail=$2; has_avail=1 }
    /^MemFree:/ { free=$2 }
    END {
      if (total > 0) {
        effective = has_avail ? avail : free
        printf "%d", int(((total - effective) * 100) / total)
      }
    }
  ' /proc/meminfo 2>/dev/null || true)"
fi

if [[ -z "$ram_val" ]] && command -v free >/dev/null 2>&1; then
  ram_val="$(LC_ALL=C free -m 2>/dev/null | awk '/^Mem:/ { if ($2 > 0) printf "%d", int((($2 - $7) * 100) / $2) }' || true)"
fi

if [[ "$ram_val" =~ ^[0-9]+$ ]]; then
  RAM_PCT="$ram_val"
  if [[ "$RAM_PCT" -ge "$RAM_THRESHOLD" ]]; then
    FAILURES+=("Uso de memória RAM atingiu ${RAM_PCT}% (limite: ${RAM_THRESHOLD}%).")
  fi
else
  FAILURES+=("Não foi possível calcular o uso de memória RAM.")
fi

# Máquina de estados anti-spam
PREV_STATE="OK"
if [[ -f "$STATE_FILE" ]]; then
  PREV_STATE="$(tr -d '[:space:]' < "$STATE_FILE" 2>/dev/null || echo "OK")"
  if [[ "$PREV_STATE" != "FAIL" && "$PREV_STATE" != "OK" ]]; then
    PREV_STATE="OK"
  fi
fi

mkdir -p "$(dirname "$STATE_FILE")"

if [[ "${#FAILURES[@]}" -gt 0 ]]; then
  SUMMARY=""
  for item in "${FAILURES[@]}"; do
    SUMMARY="${SUMMARY}- ${item}
"
  done

  log "FAIL (disco=${DISK_PCT}%, ram=${RAM_PCT}%): ${SUMMARY//$'\n'/ | }"

  if [[ "$PREV_STATE" != "FAIL" ]]; then
    printf 'FAIL\n' > "$STATE_FILE"
    send_notification "ALERTA WATCHDOG — Câmara Digital SaaS" "$SUMMARY" || true
  else
    log "Estado anterior já era FAIL; alerta externo suprimido (anti-spam)."
  fi
  exit 1
fi

log "OK (health=ok, containers=${#CONTAINERS[@]}/${#CONTAINERS[@]}, disco=${DISK_PCT}%, ram=${RAM_PCT}%)"

if [[ "$PREV_STATE" == "FAIL" ]]; then
  printf 'OK\n' > "$STATE_FILE"
  send_notification \
    "RECUPERADO — Câmara Digital SaaS" \
    "Todos os serviços voltaram ao normal (disco=${DISK_PCT}%, ram=${RAM_PCT}%)." || true
else
  printf 'OK\n' > "$STATE_FILE"
fi

exit 0
