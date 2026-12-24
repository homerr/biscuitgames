//! HTTP application wiring, kept separate from `main` so tests can build the
//! same router without starting a server.

pub mod assets;
pub mod decks;

use std::sync::LazyLock;

use axum::{
    Json, Router,
    http::{StatusCode, header},
    response::{Html, IntoResponse, Response},
    routing::get,
};
use serde::Serialize;
use tower_http::trace::TraceLayer;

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

pub fn app() -> Router {
    Router::new()
        .route("/", get(index))
        .route("/styles.css", get(styles))
        .route("/app.js", get(app_script))
        .route("/api/health", get(health))
        .route("/api/decks", get(list_decks))
        .fallback(not_found)
        .layer(TraceLayer::new_for_http())
}

async fn index() -> Html<&'static str> {
    Html(INDEX_PAGE.as_str())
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

#[derive(Serialize)]
struct Health {
    status: &'static str,
}

async fn health() -> Json<Health> {
    Json(Health { status: "ok" })
}

async fn list_decks() -> Json<Vec<decks::Deck>> {
    Json(decks::builtin())
}

async fn not_found() -> Response {
    (StatusCode::NOT_FOUND, "Not found").into_response()
}
