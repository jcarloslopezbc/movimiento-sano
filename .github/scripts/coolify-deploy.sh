#!/usr/bin/env bash
# Triggers a Coolify deployment of one application and waits until it finishes.
# Used by publish.yml (staging) and release.yml (production).
# Environment: COOLIFY_URL, COOLIFY_TOKEN (API token with read + deploy), APP_UUID.
set -euo pipefail
# The VPS now and then never answers a connection from the runner (curl exit 28 with no
# connection, 5 of 38 deploys up to 2026-12-17). Retry only when no connection was opened:
# Coolify never got the request, so retrying cannot start a second deployment.
body=$(mktemp)
for try in 1 2 3 4; do
  code=0
  connected=$(curl -sSf --connect-timeout 10 --max-time 30 -o "$body" -w '%{time_connect}' \
    -X POST "$COOLIFY_URL/api/v1/deploy?uuid=$APP_UUID&force=false" \
    -H "Authorization: Bearer $COOLIFY_TOKEN") || code=$?
  [ "$code" -eq 0 ] && break
  never_connected=$(awk -v t="${connected:-0}" 'BEGIN { print (t + 0 == 0) ? "yes" : "no" }')
  if [ "$try" -lt 4 ] && { [ "$code" -eq 7 ] || [ "$code" -eq 28 ]; } && [ "$never_connected" = yes ]; then
    echo "::warning::Could not connect to Coolify (curl exit $code), retrying in 10 s ($try/3)"
    sleep 10
    continue
  fi
  echo "::error::Coolify deploy request failed (curl exit $code)"
  exit 1
done
response=$(cat "$body")
deployment=$(echo "$response" | jq -r '.deployments[0].deployment_uuid // empty')
if [ -z "$deployment" ]; then
  echo "::error::Coolify did not return a deployment UUID"
  exit 1
fi
echo "Deployment: $deployment"
for attempt in $(seq 1 60); do
  status=$(curl -fsS --max-time 30 --retry 3 --retry-delay 5 --retry-all-errors \
    "$COOLIFY_URL/api/v1/deployments/$deployment" \
    -H "Authorization: Bearer $COOLIFY_TOKEN" | jq -r '.status')
  echo "[$attempt] status=$status"
  case "$status" in
    finished) exit 0 ;;
    failed|cancelled*) echo "::error::Coolify deployment $deployment ended with status $status"; exit 1 ;;
  esac
  sleep 10
done
echo "::error::Timed out waiting for deployment $deployment"
exit 1
