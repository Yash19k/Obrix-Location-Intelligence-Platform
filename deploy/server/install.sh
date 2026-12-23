#!/bin/bash
# Runs on the server, as root, from an unpacked release (see ../release.sh).
# Prepares everything first and switches to the new release last. If the new
# release does not become healthy, the previous one is started again.
set -euo pipefail
export PATH="$PATH:/snap/bin"
release=$(cd "$(dirname "$0")/.." && pwd)
domain=$1 bucket=$2 region=$3
app=/opt/obrix
say() { echo "== $*"; }
# Root runs scripts from here, so the web app's own user must not be able to change them.
chown root:root "$app" "$app/releases"

say "Settings"
install -d -m 700 /etc/obrix
params=$(aws ssm get-parameters-by-path --region "$region" --path /obrix/prod --with-decryption --output json)
secret() {
  local value; value=$(jq -er --arg n "/obrix/prod/$1" '.Parameters[] | select(.Name==$n) | .Value' <<<"$params")
  [[ $value != *[\'\\$'\n']* ]] || { echo "Secret $1 contains a quote, backslash or line break" >&2; exit 1; }
  printf "%s" "$value"
}
SECRET_KEY=$(secret SECRET_KEY) DB_PASSWORD=$(secret DB_PASSWORD) GROQ_API_KEY=$(secret GROQ_API_KEY) ADMIN_PASSWORD=$(secret ADMIN_PASSWORD)
umask 077
cat > /etc/obrix/env.new <<ENV
DJANGO_SETTINGS_MODULE='config.settings.production'
SECRET_KEY='$SECRET_KEY'
GROQ_API_KEY='$GROQ_API_KEY'
DB_NAME='obrix'
DB_USER='obrix'
DB_PASSWORD='$DB_PASSWORD'
DB_HOST='127.0.0.1'
ALLOWED_HOSTS='$domain,127.0.0.1'
CSRF_TRUSTED_ORIGINS='https://$domain'
NUM_PROXIES='1'
ENV
mv /etc/obrix/env.new /etc/obrix/env
echo "OPS_BUCKET=$bucket" > /etc/obrix/deploy
umask 022

say "Database"
runuser -u postgres -- psql -qtAc "SELECT 1 FROM pg_roles WHERE rolname='obrix'" | grep -q 1 || runuser -u postgres -- createuser obrix
DB_PASSWORD="$DB_PASSWORD" runuser -u postgres -- psql -q <<'SQL'
\getenv pw DB_PASSWORD
ALTER ROLE obrix LOGIN PASSWORD :'pw';
SQL
runuser -u postgres -- psql -qtAc "SELECT 1 FROM pg_database WHERE datname='obrix'" | grep -q 1 || runuser -u postgres -- createdb -O obrix obrix
runuser -u postgres -- psql -qd obrix -c "CREATE EXTENSION IF NOT EXISTS postgis"

say "Python packages"
# One environment per set of requirements: unchanged requirements are reused, and
# an older release keeps the packages it was made for.
venv=$app/venvs/$(cat "$release"/backend/requirements/{base,production,constraints}.txt | sha256sum | cut -c1-12)
if [[ ! -f $venv/.complete ]]; then
  rm -rf "$venv"; install -d "$app/venvs"; python3 -m venv "$venv"
  "$venv/bin/pip" install -q --disable-pip-version-check -r "$release/backend/requirements/production.txt" -c "$release/backend/requirements/constraints.txt"
  touch "$venv/.complete"
fi
ln -sfn "$venv" "$release/venv"

say "Application data"
chmod +x "$release"/server/*.sh
install -d -o obrix -g obrix "$release/backend/staticfiles"
manage() { (set -a; . /etc/obrix/env; set +a; cd "$release/backend"; PYTHONDONTWRITEBYTECODE=1 runuser -u obrix -- "$release/venv/bin/python" manage.py "$@"); }
manage check --deploy --fail-level ERROR 2>&1 | tail -3
manage migrate --noinput | tail -3
manage createcachetable
manage load_osm_seed
ADMIN_EMAIL=admin@obrix.local ADMIN_PASSWORD="$ADMIN_PASSWORD" manage create_admin_from_env | tail -1
manage collectstatic --noinput | tail -1
"$venv/bin/python" -m compileall -q "$release/backend"

say "Web server"
sed "s/__DOMAIN__/$domain/" "$release/server/Caddyfile" > /etc/caddy/Caddyfile.new
caddy validate --config /etc/caddy/Caddyfile.new --adapter caddyfile 2>&1 | tail -1
install -m 644 "$release"/server/obrix.service "$release"/server/obrix-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q obrix obrix-backup.timer

healthy() {
  for _ in $(seq 30); do curl -fsS -m 5 http://127.0.0.1:8000/health/ready/ 2>/dev/null && echo && return 0; sleep 1; done
  return 1
}

say "Switching"
previous=$(readlink -e "$app/current" 2>/dev/null || true)
ln -sfn "$release" "$app/current"
if ! systemctl restart obrix || ! healthy; then
  journalctl -u obrix -n 40 --no-pager >&2
  if [[ -n $previous && -d $previous && $previous != "$release" ]]; then
    ln -sfn "$previous" "$app/current"; systemctl restart obrix; echo "FAILED: went back to $(basename "$previous")" >&2
  fi
  exit 1
fi
mv /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
systemctl reload-or-restart caddy
systemctl start obrix-backup.timer
[[ -z $previous || $previous == "$release" ]] || ln -sfn "$previous" "$app/previous"

say "Cleaning up"
keep=$(readlink -e $app/current $app/previous 2>/dev/null || true)
for old in "$app"/releases/*/; do old=${old%/}; grep -qxF "$old" <<<"$keep" || rm -rf "$old"; done
used=$(readlink -f "$app"/releases/*/venv)
for old in "$app"/venvs/*/; do old=${old%/}; grep -qxF "$old" <<<"$used" || rm -rf "$old"; done
say "Live: https://$domain ($(basename "$release"))"
