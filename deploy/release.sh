#!/usr/bin/env bash
# Builds Obrix and puts it on the AWS server.
#
#   deploy/release.sh              build, upload, install
#   deploy/release.sh --rollback   go back to the previous release
#   deploy/release.sh --run "..."  run a command on the server (logs, checks)
#
# Needs: aws CLI with access to the account, node, tar. No SSH is involved.
set -euo pipefail
export AWS_PAGER="" PYTHONUTF8=1 AWS_CLI_OUTPUT_ENCODING=utf-8
# Git Bash on Windows would turn arguments such as /opt/... into Windows paths.
aws() { MSYS_NO_PATHCONV=1 command aws "$@"; }
region=${AWS_REGION:-ap-south-1} stack=${OBRIX_STACK:-obrix}
root=$(cd "$(dirname "$0")/.." && pwd)

output() { aws cloudformation describe-stacks --region "$region" --stack-name "$stack" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text | tr -d '\r'; }
server=$(output ServerId)

# Runs a command on the server and shows its output. Fails if the command failed.
on_server() {
  local json id state
  json=$(MSYS_NO_PATHCONV=1 node -e 'console.log(JSON.stringify({commands:[process.argv[1]],executionTimeout:["1200"]}))' "$1")
  id=$(aws ssm send-command --region "$region" --instance-ids "$server" --document-name AWS-RunShellScript --parameters "$json" --query Command.CommandId --output text | tr -d '\r')
  while sleep 3; do
    state=$(aws ssm get-command-invocation --region "$region" --command-id "$id" --instance-id "$server" --query Status --output text 2>/dev/null | tr -d '\r' || true)
    [[ $state == Pending || $state == InProgress || $state == Delayed || -z $state ]] || break
  done
  aws ssm get-command-invocation --region "$region" --command-id "$id" --instance-id "$server" --query '[StandardOutputContent,StandardErrorContent]' --output text
  [[ $state == Success ]] || { echo "Server command ended with: $state" >&2; return 1; }
}

case ${1:-} in
  --rollback) on_server /opt/obrix/current/server/rollback.sh; exit ;;
  --run) on_server "$2"; exit ;;
  '') ;;
  *) echo "Unknown option $1" >&2; exit 2 ;;
esac

domain=$(output Domain) bucket=$(output OpsBucketName)
name=$(date -u +%Y%m%d-%H%M%S)-$(git -C "$root" describe --always --dirty=-changed)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

echo "== Building $name"
cd "$root/frontend"
[[ -d node_modules ]] || npm ci
# The exclusion stops Git Bash from turning /api/v1 into C:/Program Files/Git/api/v1.
MSYS2_ENV_CONV_EXCL=VITE_API_BASE_URL VITE_API_BASE_URL=/api/v1 npm run build -- --logLevel error
grep -rqE '["`'"'"']/api/v1["`'"'"']' dist/assets || { echo "The build does not use /api/v1 as its API address" >&2; exit 1; }
cd "$work"
mkdir server
for f in "$root"/deploy/server/*; do tr -d '\r' < "$f" > "server/$(basename "$f")"; done
cp -r "$root/frontend/dist" web
tar -czf release.tgz server web -C "$root" \
  --exclude='.venv' --exclude='__pycache__' --exclude='.env' --exclude='.pytest_cache' --exclude='staticfiles' --exclude='media' --exclude='tests' --exclude='.tools' --exclude='*.osm' --exclude='*.pbf' backend

echo "== Uploading $(du -h release.tgz | cut -f1)"
aws s3 cp --region "$region" --only-show-errors release.tgz "s3://$bucket/releases/$name.tgz"

echo "== Installing on $server"
on_server "set -e
dir=/opt/obrix/releases/$name
mkdir -p \$dir
/snap/bin/aws s3 cp --only-show-errors s3://$bucket/releases/$name.tgz - | tar -xz --no-same-owner -C \$dir
bash \$dir/server/install.sh '$domain' '$bucket' '$region'"

curl -fsS --retry 12 --retry-all-errors --retry-delay 5 "https://$domain/health/ready/" && echo " https://$domain"
