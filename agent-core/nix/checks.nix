{
  lib,
  pkgs,
  homeConfigurations,
  nixosConfigurations,
  activationTests,
}:
let
  runtimeGoldenHashes = import ./runtime-golden-hashes.nix;
  mkAgentCoreOutputs =
    systemPkgs: golden:
    let
      render = import ./render.nix { pkgs = systemPkgs; };
      hashFor = runtime: if golden then runtimeGoldenHashes.${runtime} else null;
    in
    {
      claude = render {
        outputHash = hashFor "claude";
        runtime = "claude";
      };
      codex = render {
        outputHash = hashFor "codex";
        runtime = "codex";
      };
      pi = render {
        outputHash = hashFor "pi";
        runtime = "pi";
      };
      antigravity = render {
        outputHash = hashFor "antigravity";
        runtime = "antigravity";
      };
    };
  agentCoreOutputs = builtins.mapAttrs (_: systemPkgs: mkAgentCoreOutputs systemPkgs false) pkgs;
  agentCoreGoldenOutputs = builtins.mapAttrs (_: systemPkgs: mkAgentCoreOutputs systemPkgs true) pkgs;

  noLegacyPiSkills =
    files:
    builtins.all (
      file: file.target != ".pi/agent/skills" && !(lib.hasPrefix ".pi/agent/skills/" file.target)
    ) (builtins.attrValues files);

  agentCoreSourcesMatch =
    system:
    let
      output = agentCoreOutputs.${system};
      homeName = if system == "aarch64-darwin" then "devsisters-macbook" else "pylv-denim";
      homeFiles = homeConfigurations.${homeName}.config.home.file;
      skillActivation = homeConfigurations.${homeName}.config.home.activation.installAgentSkills;
      commonMatches = [
        (toString homeFiles.".claude/CLAUDE.md".source == "${output.claude}/CLAUDE.md")
        (!(builtins.hasAttr ".claude/skills" homeFiles))
        (toString homeFiles.".codex/AGENTS.md".source == "${output.codex}/AGENTS.md")
        (toString homeFiles.".pi/agent/AGENTS.md".source == "${output.pi}/AGENTS.md")
        (toString homeFiles.".pi/agent/APPEND_SYSTEM.md".source == "${output.pi}/APPEND_SYSTEM.md")
        (toString homeFiles.".gemini/AGENTS.md".source == "${output.antigravity}/AGENTS.md")
        (builtins.hasAttr "antigravitySettings" homeConfigurations.${homeName}.config.home.activation)
        (noLegacyPiSkills homeFiles)
        (!(builtins.hasAttr ".agents/skills" homeFiles))
        (lib.hasInfix "install --apply --target shared --target claude" skillActivation.data)
        (!(lib.hasInfix "--target openclaw" skillActivation.data))
        (builtins.elem "linkGeneration" skillActivation.after)
        (builtins.elem "codexUserConfig" skillActivation.after)
        (
          !(lib.hasInfix "/etc/codex/skills"
            homeConfigurations.${homeName}.config.home.activation.codexUserConfig.data
          )
        )
      ];
      onyx = nixosConfigurations.pylv-onyx.config;
      onyxHomeFiles = onyx.home-manager.users.gytkk.home.file;
      onyxSkillActivation = onyx.home-manager.users.gytkk.home.activation.installAgentSkills;
      linuxMatches = [
        (lib.hasInfix "install --apply --target shared --target claude" onyxSkillActivation.data)
        (toString onyxHomeFiles.".gemini/AGENTS.md".source == "${output.antigravity}/AGENTS.md")
        (builtins.hasAttr "antigravitySettings" onyx.home-manager.users.gytkk.home.activation)
        (!(lib.hasInfix "--target openclaw" onyxSkillActivation.data))
        (builtins.elem "linkGeneration" onyxSkillActivation.after)
        (builtins.elem "codexUserConfig" onyxSkillActivation.after)
        (!(builtins.hasAttr ".agents/skills" onyxHomeFiles))
        (!(builtins.hasAttr ".claude/skills" onyxHomeFiles))
        (noLegacyPiSkills onyxHomeFiles)
        (
          !(builtins.hasAttr "materializeOpenClawRuntimeTrees" onyx.home-manager.users.gytkk.home.activation)
        )
        (builtins.all (path: !(builtins.hasAttr path onyxHomeFiles)) [
          ".local/share/openclaw/agent-core/AGENTS.core.md"
          ".local/share/openclaw/agent-core/skills"
          ".local/share/openclaw/extensions/agent-core-context"
          ".local/share/openclaw/extensions/agent-session-record"
          ".openclaw/skills"
          ".openclaw/managed/agent-core/AGENTS.core.md"
          ".openclaw/extensions/agent-core-context"
          ".openclaw/extensions/agent-session-record"
        ])
        (
          !(builtins.hasAttr "systemd/user/openclaw-gateway.service.d/20-nix-runtime.conf" onyx.home-manager.users.gytkk.xdg.configFile)
        )
        (!(builtins.hasAttr "codex/skills" onyx.environment.etc))
      ];
    in
    builtins.all (matches: matches) (
      commonMatches ++ lib.optionals (system == "x86_64-linux") linuxMatches
    );
in
builtins.mapAttrs (system: systemPkgs: {
  agent-core = systemPkgs.agent-core;
  agent-core-renders =
    assert agentCoreSourcesMatch system;
    systemPkgs.runCommand "agent-core-render-check"
      {
        nativeBuildInputs = with systemPkgs; [
          agent-core
          jq
          nodejs
          ripgrep
        ];
      }
      ''
        agent-core check
        bash ${activationTests}/activation.test.sh ${
          systemPkgs.writeText "agent-skills-activation.sh" (
            builtins.unsafeDiscardStringContext
              homeConfigurations.${
                if system == "aarch64-darwin" then "devsisters-macbook" else "pylv-denim"
              }.config.home.activation.installAgentSkills.data
          )
        } shared claude
        ${lib.optionalString (system == "x86_64-linux") ''
          bash ${activationTests}/activation.test.sh ${systemPkgs.writeText "onyx-agent-skills-activation.sh" (builtins.unsafeDiscardStringContext nixosConfigurations.pylv-onyx.config.home-manager.users.gytkk.home.activation.installAgentSkills.data)} shared claude
        ''}
        test -d ${agentCoreGoldenOutputs.${system}.claude}/skills
        test -d ${agentCoreGoldenOutputs.${system}.codex}/skills/devils-advocate
        test -d ${agentCoreGoldenOutputs.${system}.pi}/skills/pi-agent
        test -f ${agentCoreGoldenOutputs.${system}.antigravity}/AGENTS.md
        test ! -e ${agentCoreGoldenOutputs.${system}.antigravity}/skills
        touch "$out"
      '';
}) pkgs
