#!/usr/bin/env bash
# Replaces one production secret with a new random value, on the VM, in /opt/klikerim.
#
#   ./rotate-secrets.sh yemot-token   # the token in Yemot's extension link
#   ./rotate-secrets.sh jwt           # signs login cookies: every host is logged out
#   ./rotate-secrets.sh db-password   # the PostgreSQL password
#   ./rotate-secrets.sh phone-keys    # re-hashes and re-encrypts every stored phone number
#
# Run it between games: the API restarts. A copy of the old .env is kept as .env.bak-<time>
# (delete it once the new value works; it holds the old secret). See docs/security.md.
set -euo pipefail
cd "$(dirname "$0")"

ENV_FILE=.env
compose() { docker compose -f docker-compose.prod.yml --env-file "$ENV_FILE" "$@"; }
rand_hex() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
rand_b64() { head -c 32 /dev/urandom | base64 | tr -d '\n'; }
current() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2-; }

# Sets KEY=value in .env without passing the value through sed (it may hold / + =).
set_var() {
  local key=$1 value=$2 tmp
  tmp=$(mktemp)
  awk -v k="$key" -v v="$value" 'BEGIN { done = 0 }
    index($0, k "=") == 1 { print k "=" v; done = 1; next }
    { print }
    END { if (!done) print k "=" v }' "$ENV_FILE" >"$tmp"
  cat "$tmp" >"$ENV_FILE" # keeps the file's owner and mode
  rm -f "$tmp"
}

[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE here" >&2; exit 1; }
what=${1:-}
case "$what" in
  yemot-token | jwt | db-password | phone-keys) ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac

cp -p "$ENV_FILE" "$ENV_FILE.bak-$(date +%Y%m%d-%H%M%S)"

case "$what" in
  yemot-token)
    token=$(rand_hex)
    set_var YEMOT_TOKEN "$token"
    compose up -d --wait api
    echo
    echo "Done. Calls are refused until Yemot's extension uses the new link. Set it now to:"
    echo "  api_link=https://$(current DOMAIN)/ivr/yemot?token=$token"
    ;;
  jwt)
    set_var JWT_SECRET "$(rand_hex)"
    compose up -d --wait api
    echo "Done. Every host must log in again."
    ;;
  db-password)
    pass=$(rand_hex)
    user=$(current POSTGRES_USER)
    # Local socket connections in the container need no password, so this works with the old one.
    compose exec -T postgres psql -v ON_ERROR_STOP=1 -U "$user" -d "$(current POSTGRES_DB)" \
      -c "ALTER USER \"$user\" WITH PASSWORD '$pass';" >/dev/null
    set_var POSTGRES_PASSWORD "$pass"
    compose up -d --wait api
    echo "Done. The database password is changed and the API reconnected with it."
    ;;
  phone-keys)
    new_hash=$(rand_b64)
    new_enc=$(rand_b64)
    compose stop api
    # If this fails nothing is saved: the old keys stay in .env and the API starts as before.
    if ! compose run --rm --no-deps --entrypoint node \
      -e NEW_PHONE_HASH_KEY="$new_hash" -e NEW_PHONE_ENC_KEY="$new_enc" \
      api dist/cli/rotate-phone-keys.js; then
      compose up -d --wait api
      echo "Rotation failed; nothing changed." >&2
      exit 1
    fi
    set_var PHONE_HASH_KEY "$new_hash"
    set_var PHONE_ENC_KEY "$new_enc"
    compose up -d --wait api
    echo "Done. Note: backups taken before now still hold numbers under the old keys."
    ;;
esac
