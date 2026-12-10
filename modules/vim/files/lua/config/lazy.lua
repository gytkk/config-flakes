-- Transitional shim so Home Manager generations built before switching
-- (whose generated init.lua still calls require('config.lazy')) continue
-- to work through the out-of-store lua/config symlink.
require("config.pack").setup()
