# Cosmic local world — Windows handoff (Phase 1)

Bring up a **solo local Cosmic GMS v83** world on Vincent’s Windows PC: MySQL + Cosmic server + Cosmic-client. Agents and Mode A server hooks come later. This guide does **not** redistribute Nexon game assets; follow Cosmic’s own client repo for installers/WZ.

**Locked for this project:** Cosmic + Cosmic-client, local-first (you host), no official Nexon, Mode A hooks later, Mac is docs/dev only.

**Sources (upstream):**

- Server: [P0nk/Cosmic](https://github.com/P0nk/Cosmic) (AGPL-3.0)
- Client instructions + files: [P0nk/Cosmic-client](https://github.com/P0nk/Cosmic-client)

**Copy-paste scaffold** (compose healthcheck overlay, env example, Mode A hook note):  
`/cursor/stores/self/internal/cosmic-handoff/`  
Handoff repo: https://github.com/vincent-tn-le/AgenticStory. Keep Cosmic / Cosmic-client as upstream clones; do not vendor Nexon assets here.

---

## Prerequisites (Windows PC)

| Need | Notes |
| --- | --- |
| Windows 10/11 x64 | Cosmic-client is a Windows localhost `.exe` |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Easiest path for MySQL + Cosmic (`docker compose up`) |
| Git + [Git LFS](https://git-lfs.com/) | Cosmic-client stores `.exe` / `.wz` in LFS — without LFS you get tiny pointer files |
| Disk | Several GB for clones, Docker images, and the Maple install directory |
| Optional | Java 21 + Maven if you prefer IDE/jar instead of Docker for the server |

WSL2 is fine **for the server** (Docker Desktop’s Linux engine). The **game client must still run on Windows**, talking to `127.0.0.1`.

---

## 1) Clone server and client

In PowerShell (or Git Bash):

```powershell
mkdir C:\cosmic-world
cd C:\cosmic-world
git clone https://github.com/P0nk/Cosmic.git
git lfs install
git clone https://github.com/P0nk/Cosmic-client.git
```

Confirm client binaries are real (not ~100-byte LFS pointers):

```powershell
Get-Item .\Cosmic-client\MapleGlobal-v83-setup.exe,
         .\Cosmic-client\HeavenMS-localhost-WINDOW.exe |
  Select-Object Name, Length
```

If sizes are tiny, run `git lfs pull` inside `Cosmic-client` (or download release assets from the Cosmic-client GitHub Releases page).

---

## 2) Start the server (Docker — recommended)

Upstream already ships `docker-compose.yml` (MySQL 8.4 + Cosmic image build).

```powershell
cd C:\cosmic-world\Cosmic
docker compose up --build
```

First build compiles the Java server inside Docker and can take several minutes. Success looks like:

```text
Cosmic is now online after … ms.
```

Also expect channel lines such as `Channel 1: Listening on port 7575` and `Listening on port 8484`.

### Optional: healthier compose (recommended copy)

Stock Cosmic compose only uses `depends_on: db` without a MySQL healthcheck. On a cold first boot, Cosmic can race MySQL and exit with `Communications link failure`. Fix:

1. Copy `/cursor/stores/self/internal/cosmic-handoff/docker-compose.override.yml` next to Cosmic’s `docker-compose.yml`, **or**
2. After MySQL is healthy, run `docker compose up -d maplestory` again.

The handoff override waits for MySQL health, sets `MYSQL_ROOT_HOST=%`, and uses password **`cosmic`** (empty root passwords are flaky with MySQL 8 + Docker Desktop).

Also set in `config.yaml`:

```yaml
DB_PASS: "cosmic"
```

(`DB_HOST` stays overridden to `db` by Compose; leave the JDBC format on port **3306** for in-compose Cosmic.)

### Fix: `Access denied for user 'root'@'172…'`

Your latest log is the giveaway: MySQL went straight to `ready for connections` with **no** `Database files initialized` / `Creating database cosmic`. That means the old `database\docker-db-data` folder was **reused**, so password / `MYSQL_ROOT_HOST` changes never applied. `(using password: YES)` means Cosmic’s `DB_PASS` also doesn’t match what that old MySQL data expects.

From `C:\Repos\cosmic-world\Cosmic`:

```powershell
docker compose down
# make sure nothing still holds the files
docker compose rm -f

# wipe MySQL data (destroys accounts/chars — fine for first setup)
Remove-Item -Recurse -Force .\database\docker-db-data -ErrorAction SilentlyContinue
Test-Path .\database\docker-db-data   # must print False

# sync password: config.yaml → DB_PASS: "cosmic"
# copy updated docker-compose.override.yml next to docker-compose.yml

docker compose up --build
```

On a **real** wipe, `db-1` logs should show init lines like `Database files initialized` and `Creating database cosmic` before Cosmic starts. If you only see `ready for connections` again, the folder wasn’t deleted (wrong directory, or file lock).

### Ports (default solo localhost)

| Port | Role |
| --- | --- |
| **8484** | Login server |
| **7575–7577** | Channels (world 0, channels 1–3; Cosmic formula WWCC with base 75) |
| **3307** | MySQL published on the host (`3307→3306` in the container) |

Keep `config.yaml` `HOST` / `LANHOST` / `LOCALHOST` at `127.0.0.1` for local play. Docker sets `DB_HOST=db` so the server talks to the MySQL service on container port **3306** (do not change that to 3307 inside the Cosmic container unless you also change how you reach MySQL).

### Config you may care about

In `Cosmic/config.yaml`:

- `AUTOMATIC_REGISTER: true` — typing a new username/password at login creates an account
- `ENABLE_PIN` / `ENABLE_PIC` — default admin uses PIN `0000`, PIC `000000`
- `WORLDS: 1` — fewer worlds = faster startup
- Rates under `worlds:` (Scania defaults include 10× exp/meso/drop in stock Cosmic)

Stock Cosmic compose uses an empty MySQL root password; this Project’s handoff override instead uses password `cosmic` (set the same in `config.yaml` `DB_PASS`). Solo localhost only — don’t expose MySQL to the LAN.

### Alternatives

- **IDE:** Java 21, set `DB_PASS` in `config.yaml`, run `net.server.Server` (needs a local MySQL schema `cosmic`).
- **Jar:** `.\mvnw.cmd clean package` then `launch.bat` (WZ XML must remain on disk; not inside the fat jar).
- **WSL-only server:** same `docker compose up` from a WSL checkout; client on Windows still targets `127.0.0.1` if ports are published to the Windows host.

---

## 3) Install Cosmic-client (follow upstream)

Do **not** copy Nexon assets from random mirrors. Use Cosmic-client’s README:

1. Run `MapleGlobal-v83-setup.exe` → install (default `C:\Nexon\MapleStory` is fine).
2. From the install directory, remove: `HShield\` (folder), `ASPLnchr.exe`, `MapleStory.exe`, `Patcher.exe`.
3. Copy all files from `Cosmic-client\cosmic-wz\` into the install directory (replace).
4. Copy `HeavenMS-localhost-WINDOW.exe` into the install directory.
5. **Windows Security:** the localhost client is often quarantined. Add exclusions for your Downloads folder and the Maple install directory before copying/running (Cosmic-client documents this). Use at your own risk.

Full detail: [P0nk/Cosmic-client README](https://github.com/P0nk/Cosmic-client/blob/master/README.md).

Default client IP is `127.0.0.1`. Only hex-edit (HxD) if the server is not on localhost — Cosmic-client README covers searching for the three `127.0.0.1` strings.

---

## 4) First login → create character → enter map

1. Ensure `docker compose` shows **Cosmic is now online**.
2. Launch `HeavenMS-localhost-WINDOW.exe` from the install directory.
3. Log in with the seeded GM account:
   - Username: `admin`
   - Password: `admin`
   - PIN: `0000`
   - PIC: `000000`
4. Create a character (or use the existing Admin char if present).
5. Enter the game. Starter / Henesys-area play is enough for Phase 1 smoke.

**GM hide:** the Admin character may be nearly invisible and mobs may not move when you are alone — type `@hide` in chat to toggle. `@commands` lists commands.

**Auto-register:** any new username/password attempt can create a normal account when `AUTOMATIC_REGISTER` is true.

---

## 5) Common pitfalls

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Unable to connect to login server | Server not up / wrong IP | Wait for “Cosmic is now online”; confirm port 8484; client must point at server IP |
| Cosmic container exits on first boot | MySQL not ready yet | Use handoff `docker-compose.override.yml`, or restart `maplestory` after DB is healthy |
| `Access denied for user 'root'@'172…'` | Stale `database\docker-db-data` and/or `DB_PASS` ≠ MySQL root password | Set `DB_PASS: "cosmic"`, copy updated override, **delete** `database\docker-db-data`, confirm `Test-Path` is False, then `docker compose up --build` |
| Client exe missing / tiny file | Git LFS not installed | `git lfs install` + `git lfs pull`, or use GitHub Releases |
| Client deleted by Defender | Heuristic on modified localhost | Add path exclusions (see Cosmic-client README) |
| Client connects in logs but UI fails | Known flaky launch | Spam double-click the client (upstream tip) |
| Wrong WZ / weird skills/UI | Skipped `cosmic-wz` overwrite | Recopy Cosmic-client `cosmic-wz` into the install dir |
| DB errors with host-run jar | Wrong JDBC port | Host→Docker MySQL uses **3307**; in-compose Cosmic→`db` uses **3306** |
| Want LAN/friends later | Client still on 127.0.0.1 | Hex-edit client IP; open firewall for 8484 + channel ports; Cosmic does not support public hosting |

---

## 6) What this cloud agent verified (2026-12-05)

On the Linux cloud VM:

| Check | Result |
| --- | --- |
| Clone P0nk/Cosmic + Cosmic-client | OK |
| `docker compose build` Cosmic image | OK |
| MySQL 8.4 container + schema `cosmic` | OK (host port 3307) |
| Stock in-compose Cosmic↔MySQL on Docker **bridge** | **Failed** here — container-to-container TCP to `db:3306` timed out (VM Docker networking quirk) |
| Cosmic JAR on host + MySQL via `localhost:3307` | **OK** — `Listening on port 8484`, channels 7575–7577, **`Cosmic is now online after 5510 ms`** |
| Cosmic-client / login / create-char / enter-map | **Not runnable here** — Windows-only client; needs your PC |

Expect Docker Desktop on Windows to behave better for stock `docker compose up` than this restricted cloud bridge. Still use the healthcheck override to avoid the MySQL race.

---

## 7) Mode A hooks (not Phase 1 — pointer only)

Later agent work adds a **server control-plane** (e.g. WS/JSON-RPC) on a Cosmic fork — not a TypeScript SDK yet.

Natural plug-in points in Cosmic (for a future fork):

- Startup: `net.server.Server#init` / `main` (`Server.java`) — spin up the agent listener after “online”
- Session / player: `client.Client`, `client.Character` — drive an in-process player session and read state
- Channel gameplay handlers under `net.server.channel.handlers` — observe or inject actions

Keep agent affordances in an adapter layer; avoid random gameplay mods unless required for headless bots.

---

## 8) Exact next step for Vincent

1. On the Windows PC: clone Cosmic + Cosmic-client (with Git LFS).
2. Copy `/cursor/stores/self/internal/cosmic-handoff/` tips into that tree (at least `docker-compose.override.yml`).
3. `docker compose up --build` until you see **Cosmic is now online**.
4. Install the client per Cosmic-client README; login `admin`/`admin`; create a char; walk a map.
5. Handoff is in **AgenticStory** on GitHub. Phase 2 / Mode A should fork Cosmic and land changes in this repo (or a sibling).
