# pylv-sepia

NixOS configuration for pylv-sepia server, managed from the main flake.

## Initial Installation

```bash
nix run github:nix-community/nixos-anywhere -- \
  --flake .#pylv-sepia \
  root@<hostname>
```

## Updating Configuration

### From Local Machine

```bash
# From repository root
nix run nixpkgs#nixos-rebuild -- switch \
  --flake .#pylv-sepia \
  --target-host root@<hostname>
```

### On the Server

```bash
sudo nixos-rebuild switch --flake .#pylv-sepia
```

Run from the configured checkout (`~/development/config-flakes` by default).
Home Manager installs out-of-store links to that checkout, so pulling the
reviewed revision there is part of applying a configuration update.

### Build memory

This host limits Nix to one package build at a time because concurrent package builds can exhaust its memory. Individual build tasks can still use multiple CPU cores.

When applying this limit for the first time from a local checkout, pass it explicitly because the new Nix settings take effect only after activation:

```bash
sudo nixos-rebuild switch --flake .#pylv-sepia --max-jobs 1
```

## Plannotator Inbox

[Sepia's Home Manager profile](../../base/pylv/sepia.nix) runs the [Plannotator CLI](../../../modules/claude/README.md) as the `plannotator-inbox.service` user unit. Lingering starts the user manager at boot without a login. Manage the Inbox with `systemctl --user` rather than starting a second copy with the CLI.

Sepia uses the [Plannotator 0.29.29 Cloudflare Access listener](https://github.com/backnotprop/plannotator/blob/v0.29.29/docs/agent-guides/inbox-cloudflare-access.md) for [Inbox](https://plannotator.pylv.dev). The user unit merges the approved owner, team, application audience (AUD), hostname and fixed port into the Inbox's machine state at startup. It leaves the dynamic local agent port private. The system cloudflared service owns the tunnel, so the Inbox's own tunnel status reports a missing token. Do not run Plannotator's tunnel setup or copy the system token.

1. In Cloudflare Zero Trust, verify that Access protects the whole hostname, with only the owner email in the [profile](../../base/pylv/sepia.nix) allowed and no bypass. Check the application AUD against the profile before routing traffic. Keep the same AUD or update the profile before switching.
2. After switching, check the user unit, the system tunnel and the listener on Sepia:

```sh
systemctl --user is-active plannotator-inbox
systemctl is-active cloudflared-tunnel
plannotator inbox status --json
curl -i -H 'Host: plannotator.pylv.dev' http://127.0.0.1:19435/api/inbox/threads
```

3. Expect the listener to return HTTP 403 with `access_token_required`. Cloudflare manages both routing records outside the flake. In Zero Trust, publish `plannotator.pylv.dev` on the `pylv-sepia` tunnel before the catch-all rule. Use `http://127.0.0.1:19435` and preserve the public Host header. Never target the private agent port. No firewall change is needed.
4. In Cloudflare DNS, verify that `plannotator.pylv.dev` has its own proxied CNAME to `<pylv-sepia-tunnel-id>.cfargotunnel.com`. Without that record, `*.pylv.dev` sends the request to a different origin. Leave the wildcard unchanged.
5. Verify that signed-out visits redirect to Access, another account is denied, and the owner can open and comment on both HTML and Markdown attachments. The browser route must refuse `/mcp` even after login. To withdraw access, remove the tunnel route first. The service reapplies its listener settings on restart.

If the owner sees HTTP 525 after sign-in, check the exact DNS record and tunnel rule above. A signed-out redirect confirms that Access handles the request but does not test the origin. The browser uses HTTPS to Cloudflare; the connector uses HTTP to the loopback listener.

The [plannotator-artifact skill](../../../agent-core/skills/plannotator-artifact/SKILL.md) is available only on Sepia. The profile links it into the Pi and Codex skill pool and Claude's skills directory, outside the global installation targets. Ask for an HTML preview or a Markdown report, or invoke it in Pi with `/skill:plannotator-artifact`. The agent submits the file locally and returns the Inbox thread link.

From the LAN desktop, set `port` to the reported Inbox port and run `ssh -N -L "${port}:127.0.0.1:${port}" gytkk@192.168.0.2`. Open the reported loopback URL in the desktop browser while the tunnel is connected. No Inbox port needs to be opened in the LAN firewall. Back up the Inbox data under `~/.plannotator/inbox`.

## Hindsight

[The native service](hindsight.nix) runs Hindsight 1.2.3 on loopback port 8888 with a dedicated PostgreSQL database and role. It uses ChatGPT plan authorization for LLM calls and computes embeddings locally with multilingual E5 small on CPU. There is no paid API-key fallback. The Nix build installs the [locked Linux CPython 3.12 wheels](hindsight-wheels.json) offline after fetching them and fetches the model by digest.

After applying the configuration, forward the OAuth callback from your browser machine and sign in as the service user:

```bash
ssh -L 1455:127.0.0.1:1455 pylv-sepia
sudo -H -u hindsight hindsight-admin chatgpt login --no-browser --enable-plan-usage
```

Open the printed URL in your local browser and approve plan usage. The service skips startup until its private credential file exists. On sepia, start it and verify readiness:

```bash
sudo systemctl start hindsight
curl --fail http://127.0.0.1:8888/health/ready
```

Tailscale Serve proxies tailnet HTTPS on port 443 to the loopback API. Before rollout, enable HTTPS certificates for the tailnet, check that sepia's Serve port 443 is unused and that tailnet policy allows the intended clients, then apply sepia first. Verify with `tailscale serve status` on sepia and `curl --fail https://pylv-sepia.tailbbb9bf.ts.net/health/ready` from a tailnet client. Do not enable Funnel. Nginx separately serves the LAN at `192.168.0.2:443` with a DNS-01 certificate and a LAN subnet allowlist. Check it with `curl --resolve hindsight.pylv.dev:443:192.168.0.2 https://hindsight.pylv.dev/health/ready`. The [managed clients](../../../modules/pi/README.md#hindsight-memory) do not use the existing Cloudflare Tunnel; retiring that external route is a separate operation. Both private routes still require the Hindsight bearer token for authenticated API calls. Keep the token in `/var/lib/hindsight/client-key` and the OAuth credentials private. Back up the Hindsight PostgreSQL database for memory recovery.

## Mote rootless Docker

The [Sepia user profile](../../base/pylv/sepia.nix) adds a PATH fallback to the existing pi-mote-docker user service. RootlessKit copies the current system link into its private /run at startup. When Nix collects that generation, runc can still find busctl through the live system profile and identify the user systemd manager. Keep cgroup v2 and systemd delegation enabled.

After applying the configuration, run `systemctl --user daemon-reload` and check `systemctl --user show pi-mote-docker.service -p DropInPaths -p Environment`. The PATH should end in `/nix/var/nix/profiles/system/sw/bin`. A running engine needs one restart to inherit the change. Schedule a maintenance window because this briefly interrupts the frontend. Pause the Mote web timers, wait for any update or recovery to finish, and check that only the expected frontend containers use the dedicated engine. Run `systemctl --user restart pi-mote-docker.service`, verify the frontend on port 4180 and resume the timers. After a later generation switch and garbage collection, verify that the next frontend replacement starts without another engine restart.

## Container services

Podman runs the Ghost container declared in
[the Ghost module](ghost.nix). The trading dashboard's container services come
from the private [trading-agent repository](https://github.com/gytkk/trading-agent).
Neither integration requires Docker Engine.

[The trading integration](trading-agent.nix) enables the product's NixOS module
for `trading.pylv.dev`, using UID 1000 and GID 100. It supplies the profile and
Access configuration under `~/.config/trading-agent`, imported databases under
`~/.local/share/trading-agent/imports/pylv-onyx-20261024/databases`, and the
account configuration and credentials under `~/.config/trading-agent/live-accounts`.

[The source pin](trading-agent-source.nix) selects the product revision; the
evaluating user's Git credentials must have read access. Review that revision
before activation. Container definitions, resource limits, health checks,
broker behavior, and product-specific deployment checks belong to that
revision's operating documentation, not a second copy in this repository.

## Mote frontend

Apply the reviewed configuration from the configured checkout as described above. The new jobs wait for an explicit enable marker. The legacy frontend continues serving on port 4180 without updates until cutover. The API route and Access policy do not change. Keep the copy of the deployment scripts in [the host profile](../../base/pylv/mote-web-updater/) in sync with pi-mote's deploy/web directory.

For the first cutover, run the following as the service owner in a subshell. Verify the old container is healthy and leave it running while preparing the blue slot. If preparation fails, do not release port 4180. The proxy takes that port only once, so plan for a brief interruption. If restarting the legacy container fails, inspect the dedicated engine before retrying.

```bash
(
  set -eu
  unset DOCKER_CONTEXT MOTE_WEB_PORT MOTE_WEB_BLUE_PORT MOTE_WEB_GREEN_PORT
  export DOCKER_HOST="unix://$XDG_RUNTIME_DIR/pi-mote-docker.sock"
  export MOTE_WEB_STATE_DIR="$HOME/.local/state/mote-web"
  export MOTE_WEB_IMAGE_REPO=ghcr.io/gytkk/mote-viewer
  export MOTE_WEB_ORIGIN=https://mote.pylv.dev
  legacy=mote-web-frontend-1
  test "$(docker inspect -f '{{.State.Health.Status}}' "$legacy")" = healthy
  MOTE_WEB_IMAGE=$(docker inspect -f '{{.Config.Image}}' "$legacy")
  export MOTE_WEB_IMAGE
  test ! -e "$MOTE_WEB_STATE_DIR/enabled"
  if test ! -e "$MOTE_WEB_STATE_DIR/route.json"; then
    node "$HOME/.local/share/mote-web-updater/blue-green.mjs" prepare
  else
    test "$(jq -r '.active.image' "$MOTE_WEB_STATE_DIR/route.json")" = "$MOTE_WEB_IMAGE"
    test "$(jq -r '.active.slot' "$MOTE_WEB_STATE_DIR/route.json")" = blue
    test "$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' mote-web-blue-frontend-1)" = "$MOTE_WEB_IMAGE healthy"
    curl --noproxy '*' --max-time 3 -fsS http://127.0.0.1:4181/ -o /dev/null
  fi
  systemctl --user stop pi-mote-web-{update,check}.timer
  docker stop "$legacy"
  if ! (touch "$MOTE_WEB_STATE_DIR/enabled" &&
        systemctl --user start pi-mote-web-proxy.service &&
        curl --noproxy '*' --retry 5 --retry-connrefused --max-time 3 -fsS http://127.0.0.1:4180/ -o /dev/null &&
        test "$(curl --noproxy '*' --max-time 3 -fsS http://127.0.0.1:4180/_mote/config.json)" = '{"hostedOrigin":"https://mote.pylv.dev"}'); then
    if test -e "$MOTE_WEB_STATE_DIR/enabled"; then
      mv "$MOTE_WEB_STATE_DIR/enabled" "$MOTE_WEB_STATE_DIR/disabled"
    fi
    systemctl --user stop pi-mote-web-proxy.service
    docker start "$legacy"
    exit 1
  fi
  systemctl --user start pi-mote-web-{check,update}.timer
)
```

Verify the signed-in Chat page and API, then check the user journal for pi-mote-web-check and pi-mote-web-update. They run every minute and every two minutes respectively. On failure, the check starts pi-mote-web-recover separately so that probes continue during recovery. Recovery can restart only the dedicated engine after repeated scope permission failures during an outage. After three unsuccessful attempts, inspect the proxy and both slots manually. A healthy check resets the retry count. Retain both local images and the state directory. For rollback, stop both timers and wait for the update, check and recovery services to finish, move the enable marker aside, stop the proxy and start the legacy container on the dedicated engine.

## Menu by pylv

The static Astro origin listens only on `127.0.0.1:12369` for
`menu.pylv.dev`; it is intentionally absent from the firewall. Nginx serves
`/srv/menu/current`, an atomic symlink to a validated release.

The dedicated `menu-deploy` account accepts only its forced SSH command. The
manual client private key lives at `~/.ssh/menu-deploy`; an encrypted recovery
copy for the administrator and deployment Mac is stored in
`secrets/menu-deploy-key.age`. GitHub Actions uses a separate CI key whose
private half exists only as the `MENU_DEPLOY_SSH_KEY` repository secret. Both
public keys have the same forced command and forwarding restrictions in
[the Menu module](menu.nix). The server is intentionally not a recipient of either private key.
To recover the manual key from the repository root:

```bash
umask 077
agx -d menu-deploy-key.age > ~/.ssh/menu-deploy
ssh-keygen -y -f ~/.ssh/menu-deploy > ~/.ssh/menu-deploy.pub
public_key="$(cut -d ' ' -f 2 ~/.ssh/menu-deploy.pub)"
rg --fixed-strings "$public_key" systems/hosts/pylv-sepia/menu.nix
```

The Sveltia CMS GitHub PAT has a recovery-only encrypted backup at
`secrets/menu-github-pat.age`. Its recipients are the administrator and both
Devsisters workstations; neither NixOS server can decrypt it. Create or rotate
the backup from the repository root with:

```bash
agx -e menu-github-pat.age
```

Use a fine-grained PAT restricted to `gytkk/menu` with `Contents: Read and
write`, and give it a short expiration. To recover it for Sveltia, decrypt it
locally with `agx -d menu-github-pat.age`, paste it only into
the CMS token prompt on a trusted browser, and clear the terminal and clipboard
afterward. The `agx` wrapper selects the repository's secrets directory and
workstation identity. The secret is intentionally not declared under `age.secrets`,
deployed to a host, or included in the CMS configuration.

From the **Menu repository checkout** on an authorized deployment machine,
stream its verified `dist` archive with the exact commit and archive SHA-256:

```bash
archive="$(mktemp)"
trap 'rm -f "$archive"' EXIT
tar --create --file "$archive" --directory dist .
revision="$(git rev-parse HEAD)"
archive_sha256="$(sha256sum "$archive" | cut --delimiter=' ' --fields=1)"
ssh -i ~/.ssh/menu-deploy menu-deploy@pylv-sepia \
  "deploy $revision $archive_sha256" < "$archive"
```

The archive must include `index.html`, `404.html`, `rss.xml`,
`sitemap-index.xml`, `admin/index.html`, and `admin/config.yml`. The server
validates and extracts it into `/srv/menu/releases/<sha>/`, then switches
`current` without restarting nginx. To roll back a retained validated release:

```bash
ssh -i ~/.ssh/menu-deploy menu-deploy@pylv-sepia \
  "rollback <40-or-64-lowercase-hex-sha>"
```

Run the following checks on `pylv-sepia` after deployment:

```bash
curl --fail --header 'Host: menu.pylv.dev' http://127.0.0.1:12369/
readlink -f /srv/menu/current
```

GitHub-hosted deployment runners join the tailnet with Tailscale workload
identity federation and the `tag:github-actions-menu` tag. Tailnet policy must
permit that tag to reach only `100.65.157.38` on `tcp:22`. The federated
identity must require GitHub's OIDC issuer, the `gytkk/menu` repository,
`refs/heads/main`, and the deployment workflow, and must have writable
`auth_keys` scope for the same tag. The workflow pins the non-secret federated
identity client ID and audience alongside the server's Ed25519 host key, and
serializes production deployments. Keep only the CI SSH private key in a
GitHub repository secret.

Cloudflare Tunnel routing and the public hostname are managed separately in
Cloudflare and are not configured by this flake. The transitional
[legacy Astro module](astro-blog-legacy.nix) keeps the old forced-command account, key and
`/srv/astro-blog` data available without serving the old nginx origin. Keep it
and the encrypted backup until two Menu releases and a rollback have been
verified; remove them only as a separate cleanup step.

## GitHub Actions runner

`gytkk/config-flakes` package CI and updates run on GitHub-hosted `ubuntu-latest`
runners, not this production host. The former self-hosted runner's 8 GiB limit
did not cover builds in `nix-daemon.service`, so CI could exhaust host memory.

After pulling the migration, stop the old runner before applying the NixOS
configuration that removes its service and decrypted token:

```bash
sudo systemctl stop github-runner-ws.service
sudo nixos-rebuild switch --flake .#pylv-sepia
```

Remove the obsolete `ws` runner registration in the repository's GitHub Actions
settings and revoke its dedicated PAT. Existing runner cache/state is not deleted
by this migration.

## Ghost

Ghost runs as one declarative Podman container using the
`ghost:6.53.0-bookworm` release pinned by OCI digest. The container runs Ghost
in production mode with SQLite and persists its complete content directory at
`/var/lib/ghost` on the host. No database password or other Ghost secret is
stored in Nix.

The container shares the host network, but Ghost binds only to
`127.0.0.1:2368`. This avoids a Podman DNAT dependency while keeping the
application private. Nginx provides the Cloudflare Tunnel origin only at
`http://127.0.0.1:12368`, forwards requests to Ghost, and fixes the public
scheme and host as `https://ghost.pylv.dev`. Neither port is opened in the
NixOS firewall.

The Ghost 6 runtime in the image accepts the SQLite configuration override, but
the Docker Official Image documentation only supports the SQLite filename in
development mode and requires MySQL for its supported production deployment.
Treat this single-instance production SQLite deployment as an intentional,
locally operated exception and test Ghost upgrades against a restored backup
before changing the pinned image.

Publication settings, staff accounts, routes, and themes remain managed in
Ghost Admin. This flake does not implement Admin API settings reconciliation
or install a custom Ghost theme.

### Deploy

Review and activate the configuration from the repository root:

```bash
nix flake check --no-build
sudo nixos-rebuild switch --flake .#pylv-sepia
```

The first activation pulls the pinned image and starts `podman-ghost.service`.
This repository does not configure the Cloudflare public hostname.

In Cloudflare Zero Trust, open the existing sepia tunnel and add this public
hostname:

- Public hostname: `ghost.pylv.dev`
- Service type: `HTTP`
- Origin URL: `http://127.0.0.1:12368`

No new tunnel token, secret, DNS listener, or firewall rule is required.

### Status and Restart

```bash
sudo systemctl status podman-ghost.service nginx.service
sudo podman healthcheck run ghost
curl --fail --head \
  --header 'Host: ghost.pylv.dev' \
  http://127.0.0.1:12368/
sudo journalctl --unit podman-ghost.service --unit nginx.service
```

Restart Ghost without restarting the Cloudflare Tunnel:

```bash
sudo systemctl restart podman-ghost.service
```

### Local Backups

`ghost-backup.timer` runs daily with up to one hour of randomized delay. It
stops `podman-ghost.service`, uses SQLite's online backup command, adds the rest
of `/var/lib/ghost` (including uploads, themes, and settings), writes archives
under `/var/lib/ghost-backups`, and removes archives older than 30 days. Because
Ghost remains stopped while both the database snapshot and content archive are
created, each completed archive is a coherent restore point. The backup starts
Ghost again after either success or failure.

Each daily or manually started backup briefly interrupts the blog while the
archive is created.

```bash
sudo systemctl status ghost-backup.timer
sudo systemctl start ghost-backup.service
sudo journalctl --unit ghost-backup.service
sudo ls -lh /var/lib/ghost-backups/ghost-*.tar.gz
```

These are local backups on the same server. They do not protect against host or
disk loss. Copy and verify them in an off-host backup system.

### Restore

Choose an archive, extract it to a staging directory, and verify the database
before stopping Ghost:

```bash
backup=/var/lib/ghost-backups/ghost-YYYYMMDDTHHMMSSZ.tar.gz
restore=/var/lib/ghost-restore
sudo test ! -e "$restore"
sudo install -d -m 0700 "$restore"
sudo tar -xzf "$backup" -C "$restore"
sudo "$(command -v sqlite3)" -readonly \
  "$restore/data/ghost.db" \
  'PRAGMA integrity_check;'
```

The integrity check must print `ok`. Then replace the content directory while
Ghost is stopped, retaining the previous directory as a local rollback:

```bash
restore=/var/lib/ghost-restore
rollback="/var/lib/ghost.before-restore-$(date --utc +%Y%m%dT%H%M%SZ)"
sudo systemctl stop podman-ghost.service
sudo mv /var/lib/ghost "$rollback"
sudo mv /var/lib/ghost-restore /var/lib/ghost
sudo chown -R 1000:1000 /var/lib/ghost
sudo chmod 0750 /var/lib/ghost
sudo systemctl start podman-ghost.service
sudo podman healthcheck run ghost
```

After verifying the public site and Ghost Admin, retain or remove the rollback
directory according to the server's storage policy.

## Adding Packages

User packages are managed via Home Manager modules in `systems/base/pylv/`.

Edit `systems/base/pylv/home.nix` or `systems/base/pylv/sepia.nix`:

```nix
home.packages = with pkgs; [
  # add packages here
];
```

## File Structure

| File | Description |
| --- | --- |
| [Host configuration](configuration.nix) | NixOS system configuration and host module imports |
| [Ghost](ghost.nix) | Ghost container, loopback nginx origin, and local backups |
| [Menu](menu.nix) | Menu static site origin and deployment integration |
| [Legacy Astro deployment](astro-blog-legacy.nix) | Previous deployment account and data retained for rollback |
| [Trading integration](trading-agent.nix) / [source pin](trading-agent-source.nix) | Product module and host runtime paths |
| [Disk layout](disk-config.nix) | Disk partitioning configuration (disko) |
| [Hardware configuration](hardware-configuration.nix) | Auto-generated hardware configuration |

## Shared Modules

This configuration uses shared modules from the main flake:

- `modules/git` - Git configuration
- `modules/zsh` - Zsh with Starship and the generated canonical theme
- `modules/vim` - Neovim configuration
- `modules/claude` - Claude Code configuration
