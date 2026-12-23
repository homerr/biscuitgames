//! Compiled-in copies of the static frontend files.
//!
//! `include_str!` embeds them in the binary, so a release build is a single
//! self-contained executable. Editing anything under `web/` requires a rebuild.

pub const INDEX_HTML: &str = include_str!("../web/index.html");
pub const STYLES_CSS: &str = include_str!("../web/styles.css");
pub const APP_JS: &str = include_str!("../web/app.js");
