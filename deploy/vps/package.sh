#!/usr/bin/env bash
# Build on Linux x86-64 with Node 24 and web/node_modules installed via npm ci.
set -euo pipefail
cd "$(dirname "$0")/../../web"
[[ $(uname -sm) == "Linux x86_64" && $(node -p 'process.versions.node.split(".")[0]') == 24 ]]
root=$PWD
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Build from an allowlist. Never feed Next the developer's .env.local or SQLite files.
cp -R src public package.json package-lock.json next.config.ts tsconfig.json node_modules "$work/"
# The build runs this first. Only this script is needed here.
mkdir "$work/scripts"
cp scripts/private-files.mjs "$work/scripts/"
cd "$work"
env -i HOME="$HOME" PATH="$PATH" NEXT_TELEMETRY_DISABLED=1 DELVE_STANDALONE=1 npm run build
app=$work/.next/standalone
cp -R public "$app/"
cp -R .next/static "$app/.next/"
# The signed Android app, offered on /get-app and in the back office. Build it first (apps-vps/delve/build-apk.sh).
version=$(sed -n 's/^ *versionName = "\(.*\)"/\1/p' "$root/../android/app/build.gradle.kts")
apk=DELVE-POS-$version.apk
test -s "$root/../dist/$apk" || { echo "Missing dist/$apk: build the Android app first" >&2; exit 1; }
rm -rf "$app/public/downloads"; mkdir -p "$app/public/downloads"
cp "$root/../dist/$apk" "$app/public/downloads/"
printf '{"version":"%s","file":"%s","bytes":%s,"sha256":"%s"}\n' "$version" "$apk" "$(stat -c %s "$root/../dist/$apk")" "$(sha256sum "$root/../dist/$apk" | cut -d' ' -f1)" > "$app/public/downloads/app.json"
# The local-only provisioning CLI is separate from the compiled web application.
mkdir -p "$app/scripts" "$app/src" "$app/ops"
cp "$root/scripts/provision.ts" "$root/scripts/databases.ts" "$app/scripts/"
cp -R src/server src/lib "$app/src/"
cp -R node_modules/zod "$app/node_modules/"
cp "$root"/../deploy/vps/{Caddyfile,delve*.service,delve-backup.timer,backup.mjs} "$app/ops/"
cd "$app"
test -s server.js
if find . \( -name '.env*' -o -name '*.db*' -o -name '*.pem' -o -name '*.sqlite*' \) -print | grep .; then
  echo 'Unexpected sensitive file in release' >&2
  exit 1
fi
mkdir -p "$root/../dist"
tar -czf "$work/delve-linux-x64.tar.gz" .
mv "$work/delve-linux-x64.tar.gz" "$root/../dist/"
cd "$root/../dist"
sha256sum delve-linux-x64.tar.gz | tee delve-linux-x64.tar.gz.sha256
