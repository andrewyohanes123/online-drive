#!/usr/bin/env bash
# Build the online-drive image and push it to a registry (docker-compose.build.yml).
#
#   ./build-image.sh                          localhost:5080/online-drive:latest, build + push
#   ./build-image.sh -u registry.example.com -t 1.2.0
#   ./build-image.sh -n                       build only, do not push
#
# Options: -u <registry host[:port]>  -t <tag>  -n (no push)  -h (help)
# Use Podman instead of Docker with: COMPOSE="podman compose" ./build-image.sh
set -euo pipefail
cd "$(dirname "$0")"

URL=localhost:5080
TAG=latest
PUSH=1

usage() { sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'; }

while getopts "t:u:nh" opt; do
  case ${opt} in
    u) URL="$OPTARG" ;;
    t) TAG="$OPTARG" ;;
    n) PUSH=0 ;;
    h) usage; exit 0 ;;
    \?) echo "Invalid parameter" >&2; usage >&2; exit 1 ;;
  esac
done

export TAG
export URL

read -r -a COMPOSE_CMD <<< "${COMPOSE:-docker compose}"
IMAGE="${URL}/online-drive:${TAG}"

if [ "$PUSH" = 1 ]; then
  echo "Building and pushing ${IMAGE}"
  "${COMPOSE_CMD[@]}" -f docker-compose.build.yml build web --push
else
  echo "Building ${IMAGE} (not pushed)"
  "${COMPOSE_CMD[@]}" -f docker-compose.build.yml build web
fi
