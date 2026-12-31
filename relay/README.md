# DELVE local relay

A small computer in the café that passes orders between the tills when the internet is down, so the kitchen still gets them.

```
waiter's phone ──┐                        ┌── kitchen screen
                 ├── café Wi-Fi ── relay ─┤
counter ─────────┘                        └── manager
        each device ── internet ── DELVE server
```

- It passes orders on. It never sends anything to the DELVE server and holds no money logic. Each device sends its own work when the internet returns, under the same ids, so nothing is recorded twice.
- It works with **DELVE POS in the browser** (`/pos`). The Android app does not use it yet.
- Someone must have signed in on a device before the outage. Signing in needs internet.
- Orders are kept on the relay for two days, then removed.

## What you need

- A computer that stays on, for example a Raspberry Pi 4 or a mini PC with Linux and Node.js 20 or newer. Put it, the router and the access points on a UPS.
- A fixed IP address for it (a DHCP reservation), for example `192.168.10.5`.
- A name under `relay.delve.africa`, for example `emwani.relay.delve.africa`, and a certificate for it. Browsers refuse a local address without a valid certificate.

## 1. Name and certificate

1. At the DNS provider of `delve.africa`, add an A record: `emwani.relay` → `192.168.10.5`. A private address in public DNS is normal here.
2. On the café's router, add the same name as a **local DNS entry**. Without this the name cannot be found while the internet is down. Some routers block private addresses in DNS answers ("DNS rebind protection"): allow `relay.delve.africa`.
3. Get the certificate with a **DNS-01** challenge, because the box cannot be reached from the internet. Any ACME client works, for example `certbot` or `acme.sh` with your DNS provider's plugin. Certificates end after about 90 days: automate the renewal, and copy the new files with the step in part 3. If only one office computer holds the DNS key, renew there and copy the two files to each café.

## 2. Turn it on in DELVE

Sign in to the back office as the **owner**, open **Settings → Local relay**, type `https://emwani.relay.delve.africa:8443` and save. Copy the key. It is shown once.

## 3. Install

```bash
sudo mkdir -p /opt/delve-relay /etc/delve-relay
```

The service expects Node at `/usr/local/bin/node`. If `which node` says something else, change `ExecStart` in `delve-relay.service`.

```bash
sudo install -m 644 relay.mjs /opt/delve-relay/ && sudo install -m 644 delve-relay.service /etc/systemd/system/
```

```bash
sudo install -m 600 fullchain.pem /etc/delve-relay/cert.pem && sudo install -m 600 privkey.pem /etc/delve-relay/key.pem
```

Create `/etc/delve-relay/relay.env`, readable by root only (`chmod 600`):

```
RELAY_SECRET=the key from Settings
RELAY_ORIGIN=https://delve.africa
RELAY_PORT=8443
```

`RELAY_ORIGIN` is the address staff open the till at, exactly as in the browser, without a path.

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now delve-relay
```

After a certificate renewal, install the two files again and run `sudo systemctl restart delve-relay`. A restart loses nothing.

## 4. Test before you rely on it

1. On each device, open the till on the café's Wi-Fi. A browser may ask once whether the site may find devices on the local network: choose **Allow**.
2. Open `https://emwani.relay.delve.africa:8443/health` on a phone. It should say `{"ok":true}` without a warning.
3. Unplug the internet cable from the router. The till says **No internet · Café network works**.
4. Send an order. The order page shows **Saved on this device**, **Received by the kitchen**, **Waiting for the internet**. The kitchen screen must be open to count.
5. Unplug the relay too and send another order. It says **Kitchen does not have it yet**.
6. Plug both in. Both orders reach the kitchen and DELVE, once each.

## When something is wrong

| You see | Look at |
|---|---|
| "Offline" and never "Café network works" | The local DNS entry, the certificate's end date, `RELAY_ORIGIN`, and that the device is on Wi-Fi and not on mobile data |
| It worked, then stopped after a new key | Put the new key in `relay.env` and restart the relay |
| "Part of this order is still on Juma's device" | Bring that device online. If it is broken, a cashier or manager presses **Send it from here** |

Logs: `journalctl -u delve-relay`. They hold no orders.

If someone should no longer have access, switch off their login as usual. Their device could still reach the relay for up to three days, on your Wi-Fi only; make a new key to end that at once.
