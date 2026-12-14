# IIJSC Registry — On-Premises Deployment Runbook

Self-hosted deployment for the centre: a mini-PC runs both services on a
private WiFi network created by a travel router. **No internet and no
subscription required for day-to-day operation** — internet is only needed
once, during setup, to download packages.

```
staff phone/tablet ── WiFi ──>  travel router ("IIJSC-Registry")
                                     │
                              192.168.8.100  mini-PC
                                ├─ Next.js   → http://192.168.8.100:3000  (staff app)
                                └─ PocketBase→ http://192.168.8.100:8090  (API, called by the browser)
```

> **Why 8090 must be open on the LAN:** login and client-side calls hit
> PocketBase directly from the staff browser via `NEXT_PUBLIC_PB_URL`.
> Both ports stay inside the private WiFi — nothing is internet-exposed.

## 1. Bill of materials

| Item | Spec | ~Cost (one-time) |
|---|---|---|
| Mini-PC | Any used Intel NUC / Dell Micro / Lenovo Tiny — 2 GB RAM, 20 GB disk, x86_64 (ARM SBC/Pi 4 also works) | $100–120 |
| Travel router | GL.iNet Mango / Slate, or any router with static DHCP leases | $25–30 |
| UPS / surge strip | whatever powers existing equipment | $0–40 |
| USB stick (backups) | 16 GB+ | $5 |
| Staff devices | existing phones/tablets/laptops with a browser | $0 |

**Total: ~$130–195 one-time, $0/month.**

## 2. Router setup (10 min)

1. Power the router. Do **not** connect anything to its WAN port — it works
   fine as an offline access point.
2. Admin panel (GL.iNet: `http://192.168.8.1`): rename SSID to
   `IIJSC-Registry`, set a strong WPA2 password.
3. Later, once the PC is connected: **DHCP → Static lease / Address
   reservation** → pin the mini-PC's MAC to `192.168.8.100`. The app is
   built against this address; if the IP changes, bookmarks break.
4. (Optional) GL.iNet "Custom DNS / hostname" → map `registry` →
   `192.168.8.100` so staff can browse `http://registry:3000`.

## 3. Mini-PC OS

1. Flash **Debian 12** or **Ubuntu Server 24.04** (minimal, no desktop) via
   a USB installer. Hostname: `iijsc-registry`. Create user `iijsc`.
2. **BIOS: enable "Restore on AC Power Loss" / "Power on after power
   failure"** — after an outage the PC must come back by itself.
3. Connect it to the router (WiFi or ethernet — ethernet preferred), then:

```bash
sudo apt update && sudo apt install -y git curl unzip avahi-daemon
# Node 22 LTS
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

`avahi-daemon` gives `iijsc-registry.local` on Apple devices; Android
staff use the IP or the router DNS name from step 2.4.

## 4. PocketBase

```bash
sudo mkdir -p /opt/iijsc && sudo chown iijsc:iijsc /opt/iijsc && cd /opt/iijsc
# binary (check pocketbase.io for the latest version; example: 0.30.x)
curl -LO https://github.com/pocketbase/pocketbase/releases/download/v0.30.4/pocketbase_0.30.4_linux_amd64.zip
unzip pocketbase_0.30.4_linux_amd64.zip && chmod +x pocketbase
```

Copy `pb/pb_hooks` and `pb/pb_migrations` from this repo into
`/opt/iijsc/` (e.g. `scp -r pb/pb_hooks pb/pb_migrations iijsc@192.168.8.100:/opt/iijsc/`).

```bash
cd /opt/iijsc
./pocketbase migrate up --dir pb_data --migrationsDir pb_migrations
./pocketbase superuser create admin@iijsc.example '<strong-password>' --dir pb_data
```

**Do NOT run `npm run seed` here** — seeds are test users. Create real
staff accounts later through the app's Staff page or the PB console.

## 5. Registry app

```bash
cd /opt/iijsc
git clone https://github.com/frankD49/IIJSC.git app   # or scp the repo
cd app
npm ci
echo "NEXT_PUBLIC_PB_URL=http://192.168.8.100:8090" > .env.local
npm run build
```

`NEXT_PUBLIC_PB_URL` is baked into the browser bundle at build time —
it must be the **LAN IP**, not `127.0.0.1` (staff browsers aren't the PC).

## 6. systemd units (auto-start, survive reboots)

`/etc/systemd/system/iijsc-pb.service`:

```ini
[Unit]
Description=IIJSC PocketBase
After=network.target

[Service]
User=iijsc
WorkingDirectory=/opt/iijsc
ExecStart=/opt/iijsc/pocketbase serve --http 0.0.0.0:8090 \
  --dir /opt/iijsc/pb_data --migrationsDir /opt/iijsc/pb_migrations \
  --hooksDir /opt/iijsc/pb_hooks --publicDir /opt/iijsc/pb_public
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/iijsc-web.service`:

```ini
[Unit]
Description=IIJSC Registry web app
After=network.target iijsc-pb.service

[Service]
User=iijsc
WorkingDirectory=/opt/iijsc/app
Environment=NODE_ENV=production PORT=3000
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now iijsc-pb iijsc-web
```

## 6b. RCF contact finder (no extra service)

PocketBase also serves the companion **Registry Contact Finder** at
`http://192.168.8.100:8090/rcf/` — a single-page app for the code↔phone
linkage the registry deliberately doesn't hold (`contact_links`
collection, kept out of the export set). Staff sign in with the same
registry account; shareable across every device on the WiFi. It's served
from `pb/pb_public/` via the `--publicDir` flag — already in the systemd
unit below if you copied `pb/` wholesale.

## 7. First login & staff accounts

1. From any device on the WiFi: `http://192.168.8.100:8090/_/` → sign in
   with the superuser → `users` collection → create the first **admin**
   registry user (email, password ≥ 8, `role = admin`, `can_export` as
   appropriate).
2. `http://192.168.8.100:3000` → sign in as that admin → **Staff** page →
   create the remaining data_entry / reviewer accounts.
3. Bookmark `http://192.168.8.100:3000` on every staff device (or the
   `registry` hostname from step 2.4).

## 8. Backups — nightly

`/opt/iijsc/backup.sh` (chmod +x, run as a nightly cron `0 2 * * *`):

```bash
#!/bin/bash
set -e
STAMP=$(date +%F)
mkdir -p /opt/iijsc/backups
# PB backup API is SQLite-safe; falls back to a file snapshot
curl -sf -X POST "http://127.0.0.1:8090/api/backups" \
  -H "Authorization: ${SUPERUSER_TOKEN}" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"auto-${STAMP}.zip\"}" \
|| tar czf "/opt/iijsc/backups/pb_data-${STAMP}.tgz" -C /opt/iijsc pb_data
# keep 30 days
find /opt/iijsc/backups -name "*.tgz" -mtime +30 -delete
```

- PB's own backups land in `pb_data/backups/`; mirror `/opt/iijsc/backups`
  **plus** `pb_data/backups` to the USB stick weekly, or `rclone` to a free
  Backblaze B2 / Google Drive whenever the PC briefly gets internet.
- **Test restore quarterly**: unzip into a scratch dir, serve it locally,
  confirm records appear. A backup never restored is not a backup.

## 9. Operating it

| Task | Command |
|---|---|
| Update the app | `cd /opt/iijsc/app && git pull && npm ci && npm run build && sudo systemctl restart iijsc-web` |
| Check services | `systemctl status iijsc-pb iijsc-web` / `journalctl -u iijsc-pb -f` |
| After power cut | nothing — BIOS powers on, systemd starts both services; verify with a browser |
| Health check | `curl http://192.168.8.100:8090/api/health` → `{"code":200}` |

## 10. Hardening (optional but recommended)

- The PB admin console is at `http://192.168.8.100:8090/_/` — reachable by
  anyone on the WiFi. It's password-gated, but you can hide it entirely by
  putting Caddy in front on the PC (`reverse_proxy` with a `not path /_*`
  matcher) — only if the extra moving part is wanted.
- Keep the WiFi password to staff; the router admin password differs from
  the WiFi password.
- If remote access is ever needed (e.g., the data custodian reviews from
  home), install `cloudflared` on the PC — **do not** port-forward on the
  router.

## 11. Go-live checklist

- [ ] Episode creation → submit → return → approve → export runs end-to-end on a phone over the WiFi
- [ ] `pb_data` backup → restore drill on a scratch machine
- [ ] Power-cut drill: pull the plug, confirm services return and the app works
- [ ] Real staff accounts created; no `*@iijsc.test` users remain
- [ ] Router WiFi + admin passwords set; static lease confirmed (IP survives reboot)
- [ ] BIOS power-loss setting verified
