use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use tower::ServiceExt;

async fn get(uri: &str) -> axum::response::Response {
    onmyhead::app()
        .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
        .await
        .unwrap()
}

async fn send(method: Method, uri: &str) -> axum::response::Response {
    let request = Request::builder().method(method).uri(uri);
    onmyhead::app()
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap()
}

fn assert_secure(response: &axum::response::Response) {
    let headers = response.headers();
    let csp = headers[header::CONTENT_SECURITY_POLICY].to_str().unwrap();
    assert!(csp.starts_with("default-src 'none';"));
    assert!(csp.contains("frame-ancestors 'none'"));
    assert!(!csp.contains("unsafe"));
    assert_eq!(headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    assert_eq!(headers[header::REFERRER_POLICY], "no-referrer");
    assert_eq!(headers["cross-origin-opener-policy"], "same-origin");
    let permissions = headers["permissions-policy"].to_str().unwrap();
    for feature in [
        "accelerometer",
        "gyroscope",
        "fullscreen",
        "screen-wake-lock",
    ] {
        assert!(permissions.contains(&format!("{feature}=(self)")));
    }
}

#[tokio::test]
async fn every_response_has_security_headers() {
    for uri in [
        "/",
        "/app.js",
        "/sw.js",
        "/api/decks",
        "/api/health",
        "/nope",
    ] {
        assert_secure(&get(uri).await);
    }
}

#[tokio::test]
async fn only_get_and_head_are_accepted() {
    for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
        for uri in ["/", "/app.js", "/api/decks", "/api/health"] {
            let response = send(method.clone(), uri).await;
            assert_eq!(
                response.status(),
                StatusCode::METHOD_NOT_ALLOWED,
                "{method} {uri}"
            );
            assert_secure(&response);
        }
        let response = send(method, "/nope").await;
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }
    assert_eq!(send(Method::HEAD, "/").await.status(), StatusCode::OK);
}

#[tokio::test]
async fn health_reports_ok() {
    let response = get("/api/health").await;

    assert_eq!(response.status(), StatusCode::OK);
    let body = axum::body::to_bytes(response.into_body(), 1024)
        .await
        .unwrap();
    assert_eq!(&body[..], br#"{"status":"ok"}"#);
}

#[tokio::test]
async fn decks_returns_builtin_decks() {
    let response = get("/api/decks").await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/json"
    );
    let body = axum::body::to_bytes(response.into_body(), 64 * 1024)
        .await
        .unwrap();
    assert_eq!(&body[..], include_bytes!("../data/decks.json"));
    let decks: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let first = &decks[0];
    assert!(first["id"].is_string());
    assert!(first["name"].is_string());
    assert!(
        first["words"]
            .as_array()
            .is_some_and(|words| !words.is_empty())
    );
}

#[tokio::test]
async fn index_is_served_as_html() {
    let response = get("/").await;

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers().get(header::CONTENT_TYPE).unwrap(),
        "text/html; charset=utf-8"
    );
    let body = axum::body::to_bytes(response.into_body(), 64 * 1024)
        .await
        .unwrap();
    assert!(String::from_utf8_lossy(&body).contains("On My Head"));
}

#[tokio::test]
async fn index_shows_the_version() {
    let body = axum::body::to_bytes(get("/").await.into_body(), 64 * 1024)
        .await
        .unwrap();
    let html = String::from_utf8_lossy(&body);

    assert!(html.contains(&format!(">v{}<", onmyhead::VERSION)));
    assert!(html.contains(&format!("/app.js?v={}", onmyhead::VERSION)));
    assert!(!html.contains("{{version}}"));
}

#[test]
fn changelog_starts_with_the_current_version() {
    let latest = include_str!("../CHANGELOG.md")
        .lines()
        .find_map(|line| line.strip_prefix("## "))
        .expect("CHANGELOG.md needs a version heading");

    assert_eq!(
        latest.split_whitespace().next(),
        Some(env!("CARGO_PKG_VERSION")),
        "Cargo.toml and the newest CHANGELOG.md entry must match"
    );
}

#[tokio::test]
async fn app_script_and_styles_are_served() {
    let script = get("/app.js").await;
    assert_eq!(script.status(), StatusCode::OK);
    assert_eq!(
        script.headers().get(header::CONTENT_TYPE).unwrap(),
        "text/javascript; charset=utf-8"
    );

    let styles = get("/styles.css").await;
    assert_eq!(styles.status(), StatusCode::OK);
    assert_eq!(
        styles.headers().get(header::CONTENT_TYPE).unwrap(),
        "text/css; charset=utf-8"
    );
}

#[tokio::test]
async fn manifest_icons_exist() {
    let response = get("/manifest.webmanifest").await;
    assert_eq!(
        response.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/manifest+json"
    );
    let body = axum::body::to_bytes(response.into_body(), 64 * 1024)
        .await
        .unwrap();
    let manifest: serde_json::Value = serde_json::from_slice(&body).unwrap();

    for icon in manifest["icons"].as_array().unwrap() {
        let response = get(icon["src"].as_str().unwrap()).await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers().get(header::CONTENT_TYPE).unwrap(),
            "image/png"
        );
    }
}

/// One missing file would make the whole offline install fail.
#[tokio::test]
async fn service_worker_only_saves_files_that_exist() {
    let response = get("/sw.js").await;
    assert_eq!(
        response.headers().get(header::CACHE_CONTROL).unwrap(),
        "no-cache"
    );
    let body = axum::body::to_bytes(response.into_body(), 64 * 1024)
        .await
        .unwrap();
    let script = String::from_utf8_lossy(&body);
    assert!(script.contains(&format!("onmyhead-{}", onmyhead::VERSION)));
    assert!(!script.contains("{{version}}"));

    let files: Vec<_> = script
        .lines()
        .filter_map(|line| line.trim().strip_prefix('"')?.strip_suffix("\","))
        .collect();
    assert!(files.contains(&"/"));
    for file in files {
        assert_eq!(get(file).await.status(), StatusCode::OK, "{file}");
    }
}

#[tokio::test]
async fn unknown_routes_return_404() {
    let response = get("/nope").await;

    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}
