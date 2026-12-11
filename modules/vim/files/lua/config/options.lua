vim.g.mapleader = " "
vim.g.maplocalleader = "\\"

vim.g.mkdp_auto_start = 0

vim.filetype.add({
  extension = {
    mdx = "markdown",
  },
})

local opt = vim.opt

opt.autoread = true
opt.autowrite = true
-- Keep ordinary registers local over SSH and in Rex (Rex copies yanks via OSC 52).
opt.clipboard = (vim.env.TERM_PROGRAM == "rex" or vim.env.SSH_CONNECTION) and "" or "unnamedplus"
opt.completeopt = "menu,menuone,noselect"
opt.conceallevel = 0
opt.confirm = true
opt.cursorline = true
opt.expandtab = true
opt.foldlevel = 99
opt.foldlevelstart = 99
opt.foldmethod = "indent"
opt.formatoptions = "jcroqlnt"
opt.ignorecase = true
opt.inccommand = "nosplit"
opt.jumpoptions = "view"
opt.laststatus = 3
opt.linebreak = true
opt.list = true
opt.listchars:append({ trail = " " })
opt.mouse = "a"
opt.number = true
opt.pumblend = 10
opt.pumheight = 10
opt.relativenumber = false
opt.ruler = false
opt.scrolloff = 2
opt.sessionoptions = { "buffers", "curdir", "tabpages", "winsize", "help", "globals", "skiprtp", "folds" }
opt.shiftround = true
opt.shiftwidth = 2
-- 'W' suppresses "written" messages natively without needing a message router plugin.
opt.shortmess:append({ W = true, I = true, c = true, C = true })
opt.showmode = false
opt.sidescrolloff = 8
opt.signcolumn = "yes"
opt.smartcase = true
opt.smartindent = true
opt.smoothscroll = true
opt.spelllang = { "en" }
opt.splitbelow = true
opt.splitkeep = "screen"
opt.splitright = true
opt.tabstop = 2
opt.termguicolors = true
opt.timeoutlen = 300
opt.undofile = true
opt.undolevels = 10000
opt.updatetime = 200
opt.virtualedit = "block"
opt.wildmode = "longest:full,full"
opt.winminwidth = 5
opt.wrap = false
