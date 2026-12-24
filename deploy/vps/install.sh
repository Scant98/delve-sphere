#!/usr/bin/env bash
# Fresh dedicated Ubuntu VPS only. Run from the directory containing the release and checksum.
set -euo pipefail
domain=${1:?Supply the public DNS hostname}
[[ $EUID == 0 && $(uname -m) == x86_64 ]] || { echo "Requires root on x86-64"; exit 1; }
[[ $domain =~ ^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$ ]] || { echo "Invalid hostname"; exit 1; }
for path in /opt/delve /var/lib/delve /var/lib/delve-backups /etc/systemd/system/delve* /etc/caddy/Caddyfile.before-delve; do
  if [[ -e $path || -L $path ]]; then echo "Existing installation: $path"; exit 1; fi
done
if id delve &>/dev/null || getent group delve >/dev/null; then echo "Existing service account"; exit 1; fi
command -v caddy curl systemctl >/dev/null
test -f /etc/caddy/Caddyfile
/usr/local/bin/node -e 'if (Number(process.versions.node.split(".")[0]) !== 24) process.exit(1); require("node:sqlite")'
archive=delve-linux-x64.tar.gz
[[ $(sha256sum "$archive") == "$(cat "$archive.sha256")" ]] || { echo "Checksum mismatch"; exit 1; }
release=/opt/delve/releases/$(date -u +%Y%m%dT%H%M%SZ)
install -d "$release"
tar --no-same-owner -xzf "$archive" -C "$release"
ln -s "$release" /opt/delve/current
useradd --system --user-group --home-dir /var/lib/delve --no-create-home --shell /usr/sbin/nologin delve
install -d -o delve -g delve -m 700 "$release/.next/cache"
install -m 644 "$release"/ops/delve*.service "$release"/ops/delve-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now delve.service
curl -fsS --retry 10 --retry-connrefused --retry-delay 1 http://127.0.0.1:3000/api/v1/health
systemctl start delve-backup.service
systemctl enable --now delve-backup.timer
sed "s/^pos.example.com /$domain /" "$release/ops/Caddyfile" > "$release/ops/Caddyfile.live"
caddy validate --adapter caddyfile --config "$release/ops/Caddyfile.live"
cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-delve
install -m 644 "$release/ops/Caddyfile.live" /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
echo "Check https://$domain/api/v1/health after certificate issuance."
