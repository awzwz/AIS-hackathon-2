#!/usr/bin/env bash
# Регистрация вебхука в Green API (setSettings). Секреты берутся из .env в корне проекта.
# Пример:
#   cd aqbobek-ai
#   ./deploy/green-api-set-webhook.sh 'https://ВАШ_ПУБЛИЧНЫЙ_ХОСТ/webhook/whatsapp'
#
# Для локальной отладки используйте ngrok / cloudflared и подставьте выданный https-URL.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Создайте .env из .env.example и заполните GREEN_API_*"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

WEBHOOK_URL="${1:-${GREEN_WEBHOOK_PUBLIC_URL:-}}"
if [[ -z "${WEBHOOK_URL}" ]]; then
  echo "Укажите публичный URL вебхука (как его видит Green API), например:"
  echo "  $0 'https://abc123.ngrok-free.app/webhook/whatsapp'"
  echo "или задайте в .env переменную GREEN_WEBHOOK_PUBLIC_URL и запустите без аргументов."
  exit 1
fi

BASE="${GREEN_API_URL:-https://api.green-api.com}"
BASE="${BASE%/}"

curl -sS -X POST "${BASE}/waInstance${GREEN_API_INSTANCE}/setSettings/${GREEN_API_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{
    \"webhookUrl\": \"${WEBHOOK_URL}\",
    \"incomingWebhook\": \"yes\",
    \"stateWebhook\": \"yes\",
    \"outgoingWebhook\": \"yes\",
    \"outgoingMessageWebhook\": \"yes\",
    \"outgoingAPIMessageWebhook\": \"no\",
    \"editedMessageWebhook\": \"no\",
    \"deletedMessageWebhook\": \"no\"
  }" | tee /dev/stderr
echo ""
