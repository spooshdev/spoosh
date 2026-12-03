#!/usr/bin/env bash
#
# Upload a zip to the Chrome Web Store (API v2) and submit it for publishing.
#
# Usage:
#   publish-chrome-extension.sh <zip-file> <version>   upload and submit for review
#   publish-chrome-extension.sh --check                check credentials and print item status
#
# Required env:
#   CWS_CLIENT_ID, CWS_CLIENT_SECRET, CWS_REFRESH_TOKEN  OAuth credentials of the item owner
#   CWS_PUBLISHER_ID                                     Developer Dashboard > Publisher > Settings
#   CWS_EXTENSION_ID                                     32-char item ID
#
# Optional env (used by tests):
#   CWS_API_URL, CWS_TOKEN_URL, CWS_POLL_INTERVAL, CWS_POLL_ATTEMPTS

set -euo pipefail

MODE="publish"

if [[ "${1:-}" == "--check" ]]; then
  MODE="check"
else
  ZIP_FILE="${1:?zip file is required}"
  VERSION="${2:?version is required}"
fi

: "${CWS_CLIENT_ID:?CWS_CLIENT_ID is required}"
: "${CWS_CLIENT_SECRET:?CWS_CLIENT_SECRET is required}"
: "${CWS_REFRESH_TOKEN:?CWS_REFRESH_TOKEN is required}"
: "${CWS_PUBLISHER_ID:?CWS_PUBLISHER_ID is required}"
: "${CWS_EXTENSION_ID:?CWS_EXTENSION_ID is required}"

API_URL="${CWS_API_URL:-https://chromewebstore.googleapis.com}"
TOKEN_URL="${CWS_TOKEN_URL:-https://oauth2.googleapis.com/token}"
POLL_INTERVAL="${CWS_POLL_INTERVAL:-5}"
POLL_ATTEMPTS="${CWS_POLL_ATTEMPTS:-60}"

ITEM_PATH="publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}"

log() {
  echo "[chrome-web-store] $*" >&2
}

fail() {
  echo "::error::$*" >&2
  exit 1
}

fetch_access_token() {
  local response

  response=$(curl --silent --show-error --fail-with-body "$TOKEN_URL" \
    --data-urlencode "client_id=${CWS_CLIENT_ID}" \
    --data-urlencode "client_secret=${CWS_CLIENT_SECRET}" \
    --data-urlencode "refresh_token=${CWS_REFRESH_TOKEN}" \
    --data-urlencode "grant_type=refresh_token") ||
    fail "Could not get an access token: ${response}"

  jq -r '.access_token // empty' <<<"$response"
}

api() {
  local method="$1"
  local url="$2"
  shift 2

  curl --silent --show-error --fail-with-body -X "$method" \
    -H "Authorization: Bearer ${ACCESS_TOKEN}" \
    "$@" "$url"
}

fetch_status() {
  api GET "${API_URL}/v2/${ITEM_PATH}:fetchStatus"
}

is_version_already_submitted() {
  local status="$1"

  jq -e --arg version "$VERSION" '
    [.publishedItemRevisionStatus, .submittedItemRevisionStatus]
    | map(select(. != null) | .distributionChannels[]?.crxVersion)
    | index($version) != null
  ' <<<"$status" >/dev/null
}

wait_for_async_upload() {
  local attempt state status

  for ((attempt = 1; attempt <= POLL_ATTEMPTS; attempt++)); do
    sleep "$POLL_INTERVAL"

    status=$(fetch_status) || fail "fetchStatus failed: ${status}"
    state=$(jq -r '.lastAsyncUploadState // empty' <<<"$status")

    log "Upload state: ${state:-unknown} (${attempt}/${POLL_ATTEMPTS})"

    case "$state" in
      SUCCEEDED) return 0 ;;
      FAILED) fail "Upload failed: ${status}" ;;
    esac
  done

  fail "Upload did not finish after $((POLL_INTERVAL * POLL_ATTEMPTS))s"
}

upload() {
  local response state

  log "Uploading ${ZIP_FILE}"

  response=$(api POST "${API_URL}/upload/v2/${ITEM_PATH}:upload" \
    -H "Content-Type: application/zip" \
    --data-binary "@${ZIP_FILE}") || fail "Upload request failed: ${response}"

  state=$(jq -r '.uploadState // empty' <<<"$response")

  case "$state" in
    SUCCEEDED) ;;
    IN_PROGRESS | UPLOAD_IN_PROGRESS) wait_for_async_upload ;;
    *) fail "Upload failed: ${response}" ;;
  esac

  log "Upload succeeded"
}

publish() {
  local response

  log "Submitting version ${VERSION} for review"

  response=$(api POST "${API_URL}/v2/${ITEM_PATH}:publish" \
    -H "Content-Type: application/json" \
    --data '{"publishType":"DEFAULT_PUBLISH"}') ||
    fail "Publish request failed: ${response}"

  log "Publish response: $(jq -c '{state, warningInfo}' <<<"$response")"
}

print_status() {
  local status="$1"

  log "Credentials OK"
  log "Published: $(jq -c '.publishedItemRevisionStatus | {state, versions: [.distributionChannels[]?.crxVersion]}' <<<"$status")"
  log "Submitted: $(jq -c '.submittedItemRevisionStatus // null | if . then {state, versions: [.distributionChannels[]?.crxVersion]} else null end' <<<"$status")"
}

main() {
  local status

  if [[ "$MODE" == "publish" ]]; then
    [[ -f "$ZIP_FILE" ]] || fail "Zip file not found: ${ZIP_FILE}"
  fi

  ACCESS_TOKEN=$(fetch_access_token)
  [[ -n "$ACCESS_TOKEN" ]] || fail "Token response has no access_token"

  status=$(fetch_status) || fail "fetchStatus failed: ${status}"

  if [[ "$MODE" == "check" ]]; then
    print_status "$status"
    return 0
  fi

  if is_version_already_submitted "$status"; then
    log "Version ${VERSION} is already published or in review, nothing to do"
    return 0
  fi

  upload
  publish
}

main
