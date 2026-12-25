//! Compiled-in copies of the static frontend files.
//!
//! `include_str!` and `include_bytes!` embed them in the binary, so a release build is a single
//! self-contained executable. Editing anything under `public/` requires a rebuild.

pub const INDEX_HTML: &str = include_str!("../public/onmyhead/index.html");
pub const PRIVACY_HTML: &str = include_str!("../public/privacy.html");
pub const TERMS_HTML: &str = include_str!("../public/terms.html");
pub const FAVICON_SVG: &str = include_str!("../public/favicon.svg");
pub const STYLES_CSS: &str = include_str!("../public/onmyhead/styles.css");
pub const APP_JS: &str = include_str!("../public/onmyhead/app.js");
pub const SERVICE_WORKER_JS: &str = include_str!("../public/onmyhead/sw.js");
pub const MANIFEST: &str = include_str!("../public/onmyhead/manifest.webmanifest");
pub const ICON_180: &[u8] = include_bytes!("../public/onmyhead/icons/icon-180.png");
pub const ICON_192: &[u8] = include_bytes!("../public/onmyhead/icons/icon-192.png");
pub const ICON_512: &[u8] = include_bytes!("../public/onmyhead/icons/icon-512.png");
pub const ICON_MASKABLE_512: &[u8] =
    include_bytes!("../public/onmyhead/icons/icon-maskable-512.png");
pub const FAVICON: &[u8] = include_bytes!("../public/onmyhead/icons/favicon.png");
