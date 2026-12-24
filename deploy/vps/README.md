# DELVE on an AWS test VPS

Use a **fresh dedicated Ubuntu 24.04 x86-64** Lightsail or EC2 instance with systemd. Start with 2 vCPU and 2–4 GB RAM for a small test group. This is a sizing estimate. The Linux release is built off-server. ARM needs a separate build. One Node process owns SQLite, live event listeners and webhook retries. Avoid clustered workers or a network database mount.

Use synthetic orders and staff only. The installer replaces the default Caddy site after saving a copy. Do not run it on a shared host.

## 1. Network and host

- Attach a [static IP](https://docs.aws.amazon.com/lightsail/latest/userguide/lightsail-create-static-ip.html) and point a test hostname's A record at it. Only publish AAAA when IPv6 also reaches the server.
- In the [Lightsail firewall](https://docs.aws.amazon.com/lightsail/latest/userguide/understanding-firewall-and-port-mappings-in-amazon-lightsail.html) or EC2 security group, allow TCP 80 and 443 for [Caddy HTTPS](https://caddyserver.com/docs/automatic-https). Restrict TCP 22 to your own IP. Check IPv4 and IPv6 separately. Leave 3000 closed.
- Install the [official Caddy stable Ubuntu package](https://caddyserver.com/docs/install#debian-ubuntu-raspbian) with its systemd service. Install a current [Node.js 24 Linux x64 binary](https://nodejs.org/en/download) system-wide at `/usr/local/bin/node`. The build was tested with Node 24.16.0. An nvm install under a home directory is inaccessible to these services.

On the server, the following Bash commands install the Node binary on a fresh host using the published checksum. Skip if already installed.

```bash
(
  set -euo pipefail
  test ! -e /usr/local/bin/node
  work=$(mktemp -d)
  cd "$work"
  base=https://nodejs.org/dist/latest-v24.x
  curl -fsSLO "$base/SHASUMS256.txt"
  file=$(awk '/ node-v24[.][0-9]+[.][0-9]+-linux-x64.tar.xz$/ {print $2}' SHASUMS256.txt)
  test -n "$file"
  curl -fsSLO "$base/$file"
  grep -F "  $file" SHASUMS256.txt | sha256sum -c -
  tar -xJf "$file" "${file%.tar.xz}/bin/node"
  sudo install -m 755 "${file%.tar.xz}/bin/node" /usr/local/bin/node
  /usr/local/bin/node --version
)
```

## 2. Transfer the release

The local `dist/` folder contains the ready-to-test tarball and checksum. To rebuild from the working tree on Linux x86-64 with Node 24, run `(cd web && npm ci)`, then `deploy/vps/package.sh` from the repository root. It includes uncommitted application code and excludes local environment files, databases and Git history. Run `python3 deploy/vps/smoke.py` with Caddy on PATH to test the resulting archive using temporary loopback HTTPS and a disposable database.

Replace `delve-test` with the SSH destination. Use SSH host key verification. From the local repository root run

```bash
scp dist/delve-linux-x64.tar.gz{,.sha256} deploy/vps/install.sh delve-test:
ssh delve-test
```

From the server home directory, substitute the actual DNS hostname below.

```bash
sudo bash install.sh pos.example.com
curl -fsS https://pos.example.com/api/v1/health
sudo systemctl status delve.service delve-backup.timer --no-pager
```

Expect HTTP 200 and `{"ok":true}`. Certificate issuance can take time. If startup fails inspect `sudo journalctl -u delve -u caddy -u delve-backup -n 100 --no-pager`. The installer refuses to replace a previous or partial DELVE installation. Correct the failed step directly. Keep the data directory intact.

## 3. Create a private test business

Run on the VPS. Pick a unique random eight-digit PIN. The CLI reads it without putting it in command history. Keep the generated business code. The optional sample catalogue contains products and tables. Use `--vertical retail` to create a second shop.

```bash
cd /opt/delve/current
sudo -u delve bash -c '
  umask 077
  read -rsp "Owner PIN: " OWNER_PIN
  echo
  export OWNER_PIN DATA_DIR=/var/lib/delve
  /usr/local/bin/node scripts/provision.ts --name "DELVE Test" --vertical restaurant --sample
'
sudo systemctl start delve-backup.service
```

The web login is `https://pos.example.com/login`, username `owner`. Platform administration, HTTP provisioning, debug output and public demo credentials are disabled in this installation. Do not upload .env.local or run the demo seed. Existing developer settings remain local.

## 4. Acceptance checks

1. Sign in as owner. Create separate waiter, kitchen and cashier test users. Check each role on a different device or browser profile.
2. Install `android/app/build/outputs/apk/debug/app-debug.apk` on a test device. Under **Advanced**, enter the full HTTPS origin without /api. This is a debug build with cleartext support. Use HTTPS for testing. Sign a release build before distribution.
3. Open a table order, check that it appears in the kitchen, mark it ready and settle once. Confirm receipt, order total and Home agree. Simulate payments only.
4. Turn off the phone network, add an order, reconnect and verify exactly one synced order. Let the outbox drain before changing users.
5. During a quiet test window restart DELVE with `sudo systemctl restart delve`. Confirm the browser reconnects, orders remain visible and the backup timer is active. Monitor `df -h /var/lib/delve`, service logs and response times during testing.

## Recovery and limits

The database lives at `/var/lib/delve/delve.db`. The timer runs at 02:00 East Africa time and keeps seven verified online snapshots in `/var/lib/delve-backups`. Manual backups count toward seven. Check `sudo journalctl -u delve-backup` after the first scheduled run. Snapshots contain tenant data, session hashes and webhook secrets. Restrict access and copy backups to separate encrypted storage before relying on them. Local copies cannot recover a lost VPS.

Before upgrading, take a backup and retain the previous release. To recover, pause client writes, stop the backup timer and wait for any backup job to finish. Stop DELVE. Move the complete data directory including WAL and SHM files aside. Create a fresh directory owned by delve with mode 0700 and install a verified snapshot as delve.db owned by delve with mode 0600. If reverting a migration, switch /opt/delve/current to the matching release and ensure its .next/cache is writable by delve. Start DELVE, check health, log in and reconcile orders before restarting the timer and reconnecting devices. Changes after the snapshot need separate recovery. Review pending webhook deliveries before reconnecting external systems.

This setup has one failure point. It has no managed failover, off-host backup job or external availability alert. Test those separately before using real customer records. Fiscal receipts and provider-side payment verification remain outside this test.

## Protecting employee records

The application uses ordinary SQLite. Neither the database nor the seven local snapshot files are encrypted by DELVE. Perform the following checks on the actual server **before entering personal or payroll data**. Keep a record of the results and of the last successful restore drill.

### HTTPS and access

- Use a direct DNS record for Caddy. Refer to [automatic HTTPS](https://caddyserver.com/docs/automatic-https). Keep Node bound to 127.0.0.1, expose only the proxy to the public and allow SSH only from trusted sources. Caddy overwrites X-Real-IP. Keep TRUST_PROXY=1 only in that topology. Leave COOKIE_SECURE, EXPOSE_DEBUG, DEMO_SEED and ALLOW_PRIVATE_WEBHOOKS unset.
- From a separate network, check that HTTP redirects to HTTPS and that HTTPS succeeds without certificate exceptions. Check the TLS certificate hostname and expiry. On the host verify the port 3000 listener is loopback only. Check the sign-in cookie in browser developer tools for HttpOnly, Secure and SameSite=Lax. Avoid logging PINs, cookies or response bodies.

```bash
host=pos.example.com
curl -sSI "http://$host/login"
curl -fsS "https://$host/api/v1/health"
openssl s_client -connect "$host:443" -servername "$host" -verify_hostname "$host" -verify_return_error </dev/null
sudo ss -ltnp 'sport = :3000'
```

Use one login per person and unique random eight-digit PINs. Existing four-to-eight digit PINs continue working. Use /clock on shared kiosks, never a saved password or a shared manager account. Protect downloaded payslips and clear print queues. Recheck employee links before assigning logins. Staff changes, personal information, payroll and decisions require a recent sign-in. See [OWASP reauthentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#require-re-authentication-for-sensitive-features).

### Encrypted storage

Use encrypted volumes for the database, WAL, journals, swap, local backups and restore workspace. For EC2, select encrypted EBS volumes and verify encryption and the intended KMS key in the volume details for **each** device. See [EBS encryption](https://docs.aws.amazon.com/ebs/latest/userguide/ebs-encryption.html). For self-managed disks, provision LUKS2 on new storage before copying the data. Do not format an existing database volume. Keep recovery keys separately. Verify with [cryptsetup status](https://man7.org/linux/man-pages/man8/cryptsetup-status.8.html) using the mapped device name. Provider-managed encryption must be verified in the provider console.

```bash
findmnt -T /var/lib/delve
findmnt -T /var/lib/delve-backups
lsblk -o NAME,TYPE,FSTYPE,MOUNTPOINTS
sudo stat -c '%a %U %n' /var/lib/delve /var/lib/delve-backups
```

Both directories should be 0700 and owned by delve. If using separate mounts, add RequiresMountsFor for the corresponding paths in the systemd units and test reboot before accepting writes.

### Encrypted off-server backup

Use a dedicated remote SFTP account on a different host with a verified SSH host key and an independent recovery credential. Configure an SSH alias named delve-backup for the backup operator. Use a root-only or backup-operator-only password file on encrypted storage, and escrow its contents separately. Install restic and follow [repository preparation](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html). Example commands below assume a root shell on the VPS and an empty, writable remote directory.

```bash
umask 077
install -d -m 700 /etc/delve
export RESTIC_REPOSITORY=sftp:delve-backup:/srv/backups/delve
export RESTIC_PASSWORD_FILE=/etc/delve/restic-password
# Once per new repository. Never regenerate the key for an existing repository.
test ! -e "$RESTIC_PASSWORD_FILE" && openssl rand -hex 32 > "$RESTIC_PASSWORD_FILE"
restic init
# After each successful local backup, with both variables set:
restic backup /var/lib/delve-backups --tag delve
restic snapshots --tag delve
```

Schedule the backup command after delve-backup.service succeeds using a separate systemd oneshot service and OnSuccess= on the local backup service. Configure failure alerts and a remote retention policy independent of the application host. The installer does not set up the off-server destination or schedule. Check the newest snapshot timestamp daily. Periodically run [full repository verification](https://restic.readthedocs.io/en/stable/045_working_with_repos.html) and restore to an empty directory on an isolated encrypted host with the escrowed key.

```bash
restic check --read-data
target=$(mktemp -d /var/lib/delve-restore.XXXXXXXX)
restic restore latest --tag delve --target "$target"
latest=$(find "$target" -type f -name 'delve-*.db' | sort | tail -1)
test -n "$latest" && sqlite3 -readonly "$latest" 'PRAGMA integrity_check; PRAGMA foreign_key_check;'
```

Expect exactly ok with no foreign key violations. Verify a known payslip and employee link using an isolated test instance with outbound access blocked. Keep restored data under the same access restrictions as production. A successful local snapshot alone does not demonstrate off-server recovery.
