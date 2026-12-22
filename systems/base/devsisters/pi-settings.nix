let
  base = builtins.fromJSON (builtins.readFile ../../../modules/pi/files/settings.json);
  defaultProvider = "claude-bridge";
  defaultModel = "claude-opus-5-6";
  model = "${defaultProvider}/${defaultModel}";
in
builtins.toFile "pi-devsisters-settings.json" (
  builtins.toJSON (
    base
    // {
      inherit defaultProvider defaultModel;
      subagents = base.subagents // {
        defaultModel = model;
        agentOverrides = builtins.mapAttrs (
          _: role: if role ? model then role // { inherit model; } else role
        ) base.subagents.agentOverrides;
      };
    }
  )
)
