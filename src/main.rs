use std::{net::SocketAddr, time::Duration};

use onmyhead::{VERSION, app, pages::ContactEmail};

const SHUTDOWN_GRACE: Duration = Duration::from_secs(3);

// One thread is plenty for serving a few embedded files.
#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let addr: SocketAddr = std::env::var("BIND_ADDR")
        .unwrap_or_else(|_| "0.0.0.0:3000".into())
        .parse()?;
    let contact = std::env::var_os("CONTACT_EMAIL").unwrap_or_default();
    // Anything that is not UTF-8 is turned into characters the check rejects.
    let contact = ContactEmail::parse(&contact.to_string_lossy())?;
    if contact.is_none() {
        eprintln!(
            "warning: CONTACT_EMAIL is not set, so the privacy and terms pages give no contact address"
        );
    }

    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("On My Head v{VERSION} listening on http://{addr}");

    axum::serve(listener, app(contact.as_ref()))
        .with_graceful_shutdown(shutdown_signal())
        .await?;

    Ok(())
}

/// Ctrl+C, or SIGTERM from `docker stop`, which is ignored by PID 1 unless handled.
async fn shutdown_signal() {
    let interrupt = tokio::signal::ctrl_c();
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        let mut terminate = signal(SignalKind::terminate()).expect("failed to listen for SIGTERM");
        tokio::select! {
            _ = interrupt => {}
            _ = terminate.recv() => {}
        }
    }
    #[cfg(not(unix))]
    let _ = interrupt.await;
    println!("shutting down");
    // A half-sent request would otherwise hold up the exit indefinitely.
    std::thread::spawn(|| {
        std::thread::sleep(SHUTDOWN_GRACE);
        std::process::exit(0);
    });
}
