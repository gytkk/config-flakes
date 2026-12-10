local M = {}

local automaticFiletypes = {
  "bash",
  "go",
  "gomod",
  "gosum",
  "hcl",
  "javascript",
  "javascriptreact",
  "json",
  "lua",
  "nix",
  "python",
  "rust",
  "sh",
  "terraform",
  "toml",
  "tsx",
  "typescript",
  "typescriptreact",
  "yaml",
  "zsh",
}

local maxAutomaticBufferBytes = 256 * 1024

function M.minuet_opts()
  local useGemini = (vim.env.MINUET_PROVIDER or "gemini") == "gemini"
  local hasKey = (useGemini and ((vim.env.GEMINI_API_KEY or "") ~= "" or (vim.g.gemini_api_key_path or "") ~= ""))
    or (not useGemini and (vim.g.openai_api_key_path or "") ~= "")

  return {
    provider = useGemini and "openai_compatible" or "openai",
    n_completions = 1,
    context_window = 6000,
    throttle = 900,
    debounce = 180,
    request_timeout = 4,
    notify = "warn",
    after_cursor_filter_length = 24,
    before_cursor_filter_length = 4,
    enable_predicates = {
      function()
        return vim.tbl_contains(automaticFiletypes, vim.bo.filetype)
      end,
      function()
        -- Minuet reads the whole buffer before trimming context. Check its byte count without reading text.
        local bytes = vim.api.nvim_buf_get_offset(0, vim.api.nvim_buf_line_count(0))
        return bytes >= 0 and bytes <= maxAutomaticBufferBytes
      end,
    },
    blink = { enable_auto_complete = false },
    virtualtext = {
      auto_trigger_ft = hasKey and automaticFiletypes or {},
      show_on_completion_menu = true,
    },
    provider_options = {
      openai_compatible = {
        name = "Gemini",
        end_point = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        api_key = require("config.ai").getGeminiKey,
        model = "gemini-4-hydrogen",
        optional = { reasoning_effort = "low", max_tokens = 1024 },
      },
      openai = {
        model = "gpt-6-luna",
        api_key = require("config.ai").getOpenAIKey,
        optional = {
          -- The completion budget includes reasoning tokens.
          max_completion_tokens = 1024,
          reasoning_effort = "none",
          service_tier = "fast",
        },
      },
    },
  }
end

function M.blink_opts()
  local tab_actions = vim.deepcopy(require("blink.cmp.keymap.presets").get("super-tab")["<Tab>"])
  table.insert(tab_actions, 1, function(cmp)
    local suggestion = require("minuet.virtualtext").action
    if suggestion.is_visible() then
      cmp.hide()
      suggestion.accept()
      return true
    end
  end)

  return {
    keymap = {
      preset = "super-tab",
      ["<Tab>"] = tab_actions,
      ["<C-y>"] = {
        function()
          require("minuet.virtualtext").action.next()
          return true
        end,
      },
    },
    sources = {
      default = { "lsp", "path", "snippets", "buffer" },
      per_filetype = {
        lua = { inherit_defaults = true, "lazydev" },
      },
      providers = {
        lazydev = {
          name = "LazyDev",
          module = "lazydev.integrations.blink",
          score_offset = 100,
        },
      },
    },
    completion = {
      accept = { auto_brackets = { enabled = true } },
      documentation = { auto_show = true, auto_show_delay_ms = 300 },
      ghost_text = { enabled = false },
      trigger = { prefetch_on_insert = false },
    },
    cmdline = { enabled = true },
    signature = { enabled = true },
    fuzzy = { implementation = "prefer_rust_with_warning" },
  }
end

function M.setup()
  require("minuet").setup(M.minuet_opts())
  require("blink.cmp").setup(M.blink_opts())
end

return M
