#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?}"
: "${CROWRULES_DISPOSABLE_DB:?}"
: "${JWT_SECRET:?}"
: "${POSTGREST_URL:?}"
[[ "$CROWRULES_DISPOSABLE_DB" == "1" ]] || { echo "Refusing non-disposable target" >&2; exit 1; }
[[ "$DATABASE_URL" != *supabase.co* && "$DATABASE_URL" != *supabase.com* ]] || { echo "Refusing hosted Supabase target" >&2; exit 1; }

make_jwt() {
  local role="$1" sub="${2:-}" header payload signature
  header="$(printf '%s' '{"alg":"HS256","typ":"JWT"}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
  if [[ -n "$sub" ]]; then
    payload="$(printf '{"role":"%s","sub":"%s","exp":1999999999}' "$role" "$sub" | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
  else
    payload="$(printf '{"role":"%s","exp":1999999999}' "$role" | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
  fi
  signature="$(printf '%s' "$header.$payload" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
  printf '%s.%s.%s' "$header" "$payload" "$signature"
}
request() {
  local url="$1" output="$2"
  shift 2
  curl --silent --show-error --output "$output" --write-out '%{http_code}' "$url" "$@"
}
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
anon="$(make_jwt anon)"
owner="$(make_jwt authenticated 10000000-0000-0000-0000-000000000001)"
other="$(make_jwt authenticated 20000000-0000-0000-0000-000000000002)"

code="$(request "$POSTGREST_URL/podcast_episodes?select=id,title" "$tmp/public.json" -H "Authorization: Bearer $anon" -H 'Accept: application/json')"
[[ "$code" == "200" ]] || { cat "$tmp/public.json"; echo "anon catalog request returned $code" >&2; exit 1; }
python3 - "$tmp/public.json" <<'PY'
import json,sys
rows=json.load(open(sys.argv[1]))
assert len(rows)==1, rows
assert rows[0]["title"]=="Public free episode", rows
PY

code="$(request "$POSTGREST_URL/podcast_episodes?select=audio_url" "$tmp/audio.json" -H "Authorization: Bearer $anon")"
[[ "$code" == "400" || "$code" == "401" || "$code" == "403" ]] || { cat "$tmp/audio.json"; echo "anon sensitive audio projection unexpectedly returned $code" >&2; exit 1; }
code="$(request "$POSTGREST_URL/podcasts?select=author_email" "$tmp/email.json" -H "Authorization: Bearer $anon")"
[[ "$code" == "400" || "$code" == "401" || "$code" == "403" ]] || { cat "$tmp/email.json"; echo "anon sensitive email projection unexpectedly returned $code" >&2; exit 1; }

code="$(request "$POSTGREST_URL/podcast_episodes?select=id,title&order=title" "$tmp/owner.json" -H "Authorization: Bearer $owner")"
[[ "$code" == "200" ]] || { cat "$tmp/owner.json"; echo "owner request returned $code" >&2; exit 1; }
python3 - "$tmp/owner.json" <<'PY'
import json,sys
rows=json.load(open(sys.argv[1]))
titles={r["title"] for r in rows}
assert "Owner draft" in titles, titles
assert "Other creator draft" not in titles, titles
PY

code="$(request "$POSTGREST_URL/podcast_episodes?select=id,title&order=title" "$tmp/other.json" -H "Authorization: Bearer $other")"
[[ "$code" == "200" ]] || { cat "$tmp/other.json"; echo "other creator request returned $code" >&2; exit 1; }
python3 - "$tmp/other.json" <<'PY'
import json,sys
rows=json.load(open(sys.argv[1]))
titles={r["title"] for r in rows}
assert "Other creator draft" in titles, titles
assert "Owner draft" not in titles, titles
PY
echo "PASS: PostgREST anon safe projection, free/published/active visibility, sensitive-column denial, and authenticated creator row isolation."
