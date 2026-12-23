#!/bin/bash
# Nightly database dump. S3 deletes dumps after 14 days (see stack.yaml).
set -euo pipefail
file=$(mktemp /var/tmp/obrix-backup.XXXXXX)
trap 'rm -f "$file"' EXIT
# The cache is temporary by nature, so its rows are left out.
runuser -u postgres -- pg_dump --format=custom --exclude-table-data=obrix_cache obrix > "$file"
runuser -u postgres -- pg_restore --list < "$file" > /dev/null   # refuse to keep an unreadable dump
/snap/bin/aws s3 cp --only-show-errors "$file" "s3://$OPS_BUCKET/backups/obrix-$(date -u +%Y%m%dT%H%M%SZ).dump"
echo "Backup stored ($(stat -c %s "$file") bytes)"
