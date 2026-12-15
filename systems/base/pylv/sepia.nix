{ inputs, pkgs, ... }:
let
  webState = "%h/.local/state/mote-web";
  webEnabled = "${webState}/enabled";
  webCommand = "/etc/profiles/per-user/gytkk/bin/node %h/.local/share/mote-web-updater/blue-green.mjs";
  webEnvironment = [
    "MOTE_WEB_IMAGE_REPO=ghcr.io/gytkk/mote-viewer"
    "MOTE_WEB_ORIGIN=https://mote.pylv.dev"
    "MOTE_WEB_STATE_DIR=${webState}"
    "MOTE_WEB_PORT=4180"
  ];
  webJob = action: {
    Unit = {
      Description = "Mote frontend: ${action}";
      ConditionPathExists = webEnabled;
      Wants = [
        "pi-mote-docker.service"
        "pi-mote-web-proxy.service"
      ];
      After = [
        "pi-mote-docker.service"
        "pi-mote-web-proxy.service"
      ];
    };
    Service = {
      Type = "oneshot";
      UMask = "0077";
      TimeoutStartSec = "5min";
      Environment =
        webEnvironment
        ++ [
          "PATH=/run/wrappers/bin:/etc/profiles/per-user/gytkk/bin:/run/current-system/sw/bin"
          "DOCKER_HOST=unix://%t/pi-mote-docker.sock"
          "XDG_RUNTIME_DIR=%t"
        ]
        ++ (if action == "check" then [ "MOTE_WEB_RECOVER_DOCKER=1" ] else [ ]);
      ExecStart = "${webCommand} ${action}";
    };
  };
  localSkills =
    (builtins.fromTOML (builtins.readFile ../../../agent-core/manifest.toml)).skill_sources.local;
  artifactSkill =
    ../../../agent-core + "/${localSkills.path}/${localSkills.skills.plannotator-artifact}";
  # Pin the approved identity independently of future Git author changes.
  inboxAccess = {
    on = true;
    host = "plannotator.pylv.dev";
    team = "pylv.cloudflareaccess.com";
    aud = "b09d6232b786fc8881156cec1a10f90d65bc020fdab6cf418ba4e09ace13eb67";
    allow = [ "gytk.kim@gmail.com" ];
    port = 19435;
  };
  configureInbox = pkgs.writeShellScript "configure-plannotator-access" ''
    set -eu
    umask 077
    dir="$HOME/.plannotator"
    ${pkgs.coreutils}/bin/mkdir -p "$dir"
    state="$dir/state.json"
    if [ -e "$dir/cloudflare-access/tunnel-token" ] || [ -L "$state" ]; then
      echo 'Refusing to replace linked state or start a second Cloudflare tunnel' >&2
      exit 1
    fi
    tmp=$(${pkgs.coreutils}/bin/mktemp "$state.XXXXXX")
    trap '${pkgs.coreutils}/bin/rm -f "$tmp"' EXIT
    input="$state"
    if [ ! -e "$state" ]; then input=/dev/null; fi
    ${pkgs.jq}/bin/jq -es --argjson access '${builtins.toJSON inboxAccess}' '
      if length == 0 then {}
      elif length == 1 and (.[0] | type == "object") and (.[0].inboxCloudflareAccess.tunnel | not) then .[0]
      else error("Unexpected Plannotator state or existing managed tunnel") end
      | .inboxCloudflareAccess = $access
    ' "$input" > "$tmp"
    if ${pkgs.diffutils}/bin/cmp -s "$tmp" "$state"; then exit 0; fi
    ${pkgs.coreutils}/bin/mv -T "$tmp" "$state"
  '';
in
{
  # pylv-sepia 환경 전용 설정

  home.packages = [
    inputs.gws.packages.${pkgs.system}.default
    pkgs.google-cloud-sdk
  ];

  # RootlessKit copies /run/current-system at startup. After GC, runc still needs busctl to select the user manager.
  xdg.configFile."systemd/user/pi-mote-docker.service.d/10-system-profile.conf".text = ''
    [Service]
    Environment=PATH=/run/wrappers/bin:/etc/profiles/per-user/gytkk/bin:/run/current-system/sw/bin:/nix/var/nix/profiles/system/sw/bin
  '';

  # pi-mote 웹 프런트엔드 GHCR 자동 업데이터
  xdg.dataFile = {
    "mote-web-updater/blue-green.mjs".source = ./mote-web-updater/blue-green.mjs;
    "mote-web-updater/compose.yaml".source = ./mote-web-updater/compose.yaml;
    "mote-web-updater/update.sh" = {
      source = ./mote-web-updater/update.sh;
      executable = true;
    };
  };

  home.file.".agents/skills/plannotator-artifact".source = artifactSkill;
  home.file.".claude/skills/plannotator-artifact".source = artifactSkill;

  systemd.user.services.plannotator-inbox = {
    Unit.Description = "Plannotator review inbox";
    Service = {
      ExecStartPre = "${configureInbox}";
      Environment = [ "PLANNOTATOR_INBOX_TAILSCALE=0" ];
      ExecStart = "%h/.local/bin/plannotator inbox --no-open";
      Restart = "always";
      RestartSec = "30s";
    };
    Install.WantedBy = [ "default.target" ];
  };

  systemd.user.services.pi-mote-web-proxy = {
    Unit = {
      Description = "Loopback proxy for the Mote static frontend";
      ConditionPathExists = webEnabled;
    };
    Service = {
      Environment = webEnvironment;
      ExecStart = "${webCommand} proxy";
      Restart = "on-failure";
      RestartSec = "5s";
    };
    Install.WantedBy = [ "default.target" ];
  };

  systemd.user.services.pi-mote-web-update = webJob "update";
  systemd.user.services.pi-mote-web-recover = webJob "check";
  systemd.user.services.pi-mote-web-check = {
    Unit = {
      Description = "Probe the Mote frontend without waiting for Docker";
      ConditionPathExists = webEnabled;
      OnFailure = [ "pi-mote-web-recover.service" ];
    };
    Service = {
      Type = "oneshot";
      Environment = webEnvironment;
      ExecStart = "${webCommand} probe";
      TimeoutStartSec = "12s";
    };
  };
  systemd.user.timers.pi-mote-web-check = {
    Unit.Description = "Check the Mote frontend every minute";
    Timer = {
      OnActiveSec = "30s";
      OnUnitActiveSec = "1min";
      AccuracySec = "5s";
    };
    Install.WantedBy = [ "timers.target" ];
  };

  systemd.user.timers.pi-mote-web-update = {
    Unit.Description = "Check for updated Mote web frontend images every 2 minutes";
    Timer = {
      OnActiveSec = "1min";
      OnUnitInactiveSec = "2min";
      AccuracySec = "15s";
      Unit = "pi-mote-web-update.service";
    };
    Install.WantedBy = [ "timers.target" ];
  };
}
