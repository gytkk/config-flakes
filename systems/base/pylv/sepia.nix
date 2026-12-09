{ inputs, pkgs, ... }:
{
  # pylv-sepia 환경 전용 설정

  home.packages = [
    inputs.gws.packages.${pkgs.system}.default
    pkgs.google-cloud-sdk
  ];

  # 서버 환경에서 불필요한 GUI 모듈 비활성화
  modules.zed.enable = false;

  # pi-mote 웹 프런트엔드 GHCR 자동 업데이터
  xdg.dataFile = {
    "mote-web-updater/compose.yaml".source = ./mote-web-updater/compose.yaml;
    "mote-web-updater/update.sh" = {
      source = ./mote-web-updater/update.sh;
      executable = true;
    };
  };

  systemd.user.services.plannotator-inbox = {
    Unit.Description = "Plannotator review inbox";
    Service = {
      ExecStart = "%h/.local/bin/plannotator inbox --no-open --tailscale";
      Restart = "always";
      RestartSec = "30s";
    };
    Install.WantedBy = [ "default.target" ];
  };

  systemd.user.services.pi-mote-web-update = {
    Unit = {
      Description = "Pull and update the Mote web frontend container from GHCR";
      Wants = [ "pi-mote-docker.service" ];
      After = [
        "pi-mote-docker.service"
        "network-online.target"
      ];
    };
    Service = {
      Type = "oneshot";
      UMask = "0077";
      TimeoutStartSec = "5min";
      Environment = [
        "PATH=/run/wrappers/bin:/etc/profiles/per-user/gytkk/bin:/run/current-system/sw/bin"
        "DOCKER_HOST=unix://%t/pi-mote-docker.sock"
        "XDG_RUNTIME_DIR=%t"
        "MOTE_WEB_IMAGE_REPO=ghcr.io/gytkk/mote-viewer"
        "MOTE_WEB_ORIGIN=https://mote.pylv.dev"
        "MOTE_WEB_PORT=4180"
      ];
      ExecStart = "${pkgs.bash}/bin/bash %h/.local/share/mote-web-updater/update.sh";
    };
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
