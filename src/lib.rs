//! HTTP application wiring, kept separate from `main` so tests can build the
//! same router without starting a server.

pub mod assets;
pub mod decks;
pub mod pages;

use std::sync::LazyLock;

use axum::{
    Router,
    body::Bytes,
    http::{HeaderName, HeaderValue, StatusCode, header},
    middleware::map_response,
    response::{Html, IntoResponse, Response},
    routing::{MethodRouter, get},
};
use pages::ContactEmail;

/// `Cargo.toml` version; debug builds (`cargo run`) are marked `-dev` so they
/// can't be mistaken for a release build such as the Docker image.
pub const VERSION: &str = if cfg!(debug_assertions) {
    concat!(env!("CARGO_PKG_VERSION"), "-dev")
} else {
    env!("CARGO_PKG_VERSION")
};

/// The version also goes in the asset URLs, so a cached script or stylesheet
/// from an older version is never used with a newer page.
static INDEX_PAGE: LazyLock<String> =
    LazyLock::new(|| assets::INDEX_HTML.replace("{{version}}", VERSION));

static SERVICE_WORKER: LazyLock<String> =
    LazyLock::new(|| assets::SERVICE_WORKER_JS.replace("{{version}}", VERSION));

/// Added to every response. The page only ever loads its own files, so the policy allows
/// nothing else: no inline script or style, no other sites, no framing, no form posts.
/// HSTS is left to whatever terminates HTTPS (see `docs/DEPLOYMENT.md`).
const SECURITY_HEADERS: [(HeaderName, &str); 5] = [
    (
        header::CONTENT_SECURITY_POLICY,
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; \
         connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; \
         form-action 'none'; frame-ancestors 'none'",
    ),
    (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    (header::REFERRER_POLICY, "no-referrer"),
    (
        HeaderName::from_static("cross-origin-opener-policy"),
        "same-origin",
    ),
    (
        HeaderName::from_static("permissions-policy"),
        "accelerometer=(self), gyroscope=(self), fullscreen=(self), screen-wake-lock=(self), \
         camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    ),
];

pub fn app(contact: Option<&ContactEmail>) -> Router {
    Router::new()
        .route("/", get(index))
        .route("/privacy", page(assets::PRIVACY_HTML, contact))
        .route("/terms", page(assets::TERMS_HTML, contact))
        .route("/favicon.svg", get(favicon))
        .route("/styles.css", get(styles))
        .route("/app.js", get(app_script))
        .route("/sw.js", get(service_worker))
        .route("/manifest.webmanifest", get(manifest))
        .route("/icons/icon-180.png", get(|| icon(assets::ICON_180)))
        .route("/icons/icon-192.png", get(|| icon(assets::ICON_192)))
        .route("/icons/icon-512.png", get(|| icon(assets::ICON_512)))
        .route(
            "/icons/icon-maskable-512.png",
            get(|| icon(assets::ICON_MASKABLE_512)),
        )
        .route("/icons/favicon.png", get(|| icon(assets::FAVICON)))
        .route("/api/health", get(health))
        .route("/decks.json", get(list_decks))
        .fallback(not_found)
        // Last, so it also covers 404 and 405 responses.
        .layer(map_response(add_security_headers))
}

async fn add_security_headers(mut response: Response) -> Response {
    for (name, value) in SECURITY_HEADERS {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}

async fn index() -> impl IntoResponse {
    // The page names the current script and stylesheet, so it must never go stale.
    (
        [(header::CACHE_CONTROL, "no-cache")],
        Html(INDEX_PAGE.as_str()),
    )
}

/// A privacy or terms page, filled in once when the router is built.
fn page(template: &str, contact: Option<&ContactEmail>) -> MethodRouter {
    let html = Bytes::from(pages::render(template, contact));
    get(move || async move { ([(header::CACHE_CONTROL, "no-cache")], Html(html)) })
}

async fn styles() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/css; charset=utf-8")],
        assets::STYLES_CSS,
    )
}

async fn app_script() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "text/javascript; charset=utf-8")],
        assets::APP_JS,
    )
}

async fn service_worker() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
            // Cloudflare caches .js files by default, which would delay updates.
            (header::CACHE_CONTROL, "no-cache"),
        ],
        SERVICE_WORKER.as_str(),
    )
}

async fn manifest() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "application/manifest+json")],
        assets::MANIFEST,
    )
}

async fn icon(png: &'static [u8]) -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "image/png")], png)
}

async fn favicon() -> impl IntoResponse {
    (
        [(header::CONTENT_TYPE, "image/svg+xml")],
        assets::FAVICON_SVG,
    )
}

async fn health() -> impl IntoResponse {
    json(r#"{"status":"ok"}"#)
}

async fn list_decks() -> impl IntoResponse {
    json(decks::JSON)
}

fn json(body: &'static str) -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "application/json")], body)
}

async fn not_found() -> Response {
    (StatusCode::NOT_FOUND, "Not found").into_response()
}
