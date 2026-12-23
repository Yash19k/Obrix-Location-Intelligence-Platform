#!/bin/bash
# Runs on the server, as root: swaps the current and the previous release.
# Database changes stay. Migrations so far only add tables and columns, or widen them.
set -euo pipefail
app=/opt/obrix
current=$(readlink -e $app/current)
previous=$(readlink -e $app/previous) || previous=
[[ -n $previous ]] || { echo "There is no previous release" >&2; exit 1; }
ln -sfn "$previous" $app/current; ln -sfn "$current" $app/previous
systemctl restart obrix
for _ in $(seq 30); do curl -fsS -m 5 http://127.0.0.1:8000/health/ready/ && echo " $(basename "$previous") is live" && exit 0; sleep 1; done
echo "The previous release is not healthy" >&2; exit 1
