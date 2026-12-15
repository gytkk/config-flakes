#!/usr/bin/env bash
# Source: pi-mote/deploy/web/update.sh
set -euo pipefail
export LC_ALL=C
cd -- "$(dirname -- "$0")"
repo="${MOTE_WEB_IMAGE_REPO:?set MOTE_WEB_IMAGE_REPO to the container image repository}"
[[ "$repo" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?(/[a-z0-9]+(([.]|_|__|-+)[a-z0-9]+)*)+$ ]] || {
  echo "Invalid MOTE_WEB_IMAGE_REPO: $repo" >&2
  exit 1
}
origin="${MOTE_WEB_ORIGIN:?set MOTE_WEB_ORIGIN to the hosted https:// origin}"

is_valid_port() {
  local value="$1"
  [[ "$value" =~ ^[1-9][0-9]{0,4}$ ]] || return 1
  (( value >= 1 && value <= 65535 ))
}

is_valid_hosted_origin() {
  local value="$1"
  [[ "$value" == https://* ]] || return 1
  local rest="${value#https://}"
  local host="${rest%%:*}"
  local origin_port=''
  if [[ "$rest" == *:* ]]; then
    origin_port="${rest#*:}"
    is_valid_port "$origin_port" && (( origin_port != 443 )) || return 1
  fi
  (( ${#host} > 0 && ${#host} <= 253 )) || return 1
  [[ "$host" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$ ]] || return 1
  local tld="${host##*.}"
  [[ ! "$tld" =~ ^[0-9]+$ && "$tld" != "localhost" ]]
}

is_valid_hosted_origin "$origin" || {
  echo "Invalid MOTE_WEB_ORIGIN: $origin" >&2
  exit 1
}

port="${MOTE_WEB_PORT:-4180}"
is_valid_port "$port" || {
  echo "Invalid MOTE_WEB_PORT: $port" >&2
  exit 1
}

is_pinned_digest() {
  local ref="$1"
  local prefix="${repo}@sha256:"
  [[ "$ref" == "${prefix}"* ]] || return 1
  local digest="${ref#"${prefix}"}"
  [[ "$digest" =~ ^[0-9a-f]{64}$ ]]
}

exec 9>"${XDG_RUNTIME_DIR:?run as the deployment user}/mote-web-update.lock"
flock -n 9 || exit 0

docker pull "$repo:main"
target=$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$repo:main" |
  awk -v repo="$repo" '!found && index($0, repo "@sha256:") == 1 {print; found=1}')
is_pinned_digest "$target" || { echo "Missing image digest for $repo" >&2; exit 1; }

export MOTE_WEB_IMAGE="$target"
export MOTE_WEB_PORT="$port"
compose=(docker compose -f compose.yaml)
id=$("${compose[@]}" ps --all -q frontend)
previous=''
previous_origin=''
previous_port=''
if [[ -n "$id" ]]; then
  previous=$(docker inspect --format '{{.Config.Image}}' "$id")
  previous_origin=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$id" |
    awk '!found && index($0, "MOTE_WEB_ORIGIN=") == 1 {print substr($0, 17); found=1}')
  previous_port=$(docker inspect --format '{{if .NetworkSettings.Ports}}{{with index .NetworkSettings.Ports "8080/tcp"}}{{range .}}{{printf "%s:%s\n" .HostIp .HostPort}}{{end}}{{end}}{{end}}' "$id" |
    awk 'NF {count++} /^127\.0\.0\.1:[1-9][0-9]*$/ {port = substr($0, 11)} END {if (count == 1) print port}')
  healthy=$(docker inspect --format '{{.State.Running}} {{with index .State "Health"}}{{.Status}}{{else}}unknown{{end}}' "$id")
  if [[ "$previous" == "$target" && "$previous_origin" == "$origin" && "$previous_port" == "$port" && "$healthy" == "true healthy" ]]; then exit 0; fi
  is_pinned_digest "$previous" || { echo "Existing frontend is not digest-pinned; refusing to replace it" >&2; exit 1; }
  if [[ "$healthy" != "true healthy" ]] || ! is_valid_hosted_origin "$previous_origin" || ! is_valid_port "$previous_port"; then
    previous=''
    previous_origin=''
    previous_port=''
  fi
fi

activate() {
  local image="$1"
  local active_origin="$2"
  local active_port="$3"
  local endpoint config
  MOTE_WEB_IMAGE="$image" MOTE_WEB_ORIGIN="$active_origin" MOTE_WEB_PORT="$active_port" "${compose[@]}" up -d --pull never --wait --wait-timeout 60 frontend &&
    endpoint=$(MOTE_WEB_IMAGE="$image" MOTE_WEB_ORIGIN="$active_origin" MOTE_WEB_PORT="$active_port" "${compose[@]}" port frontend 8080) &&
    [[ "$endpoint" == "127.0.0.1:$active_port" ]] &&
    curl --noproxy '*' -fsS --max-time 5 "http://$endpoint/" -o /dev/null &&
    config=$(curl --noproxy '*' -fsS --max-time 5 "http://$endpoint/_mote/config.json") &&
    [[ "$config" == "{\"hostedOrigin\":\"$active_origin\"}" ]]
}
if ! activate "$target" "$origin" "$port"; then
  echo "Frontend failed its health check: $target" >&2
  if [[ -n "$previous" && ( "$previous" != "$target" || "$previous_origin" != "$origin" || "$previous_port" != "$port" ) ]]; then
    echo "Restoring $previous ($previous_origin on 127.0.0.1:$previous_port)" >&2
    activate "$previous" "$previous_origin" "$previous_port" || { echo "Rollback failed" >&2; exit 1; }
  else
    "${compose[@]}" stop frontend
  fi
  exit 1
fi
