//! Lightbringer Phase 0 — authoritative game server.
//!
//! Serves the built Vite client as static files and hosts the WebSocket
//! simulation endpoint. The fixed-tick loop owns world truth; clients predict.

mod net;
mod protocol;
mod sim;
mod world;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use axum::extract::ws::WebSocketUpgrade;
use axum::extract::State;
use axum::response::IntoResponse;
use axum::routing::get;
use axum::Router;
use tokio::sync::RwLock;
use tower_http::cors::{Any, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};
use tracing::{info, Level};
use tracing_subscriber::EnvFilter;

use crate::net::{handle_socket, Bus, SharedWorld};
use crate::protocol::{ServerMessage, TICK_DT, TICK_RATE};
use crate::sim::simulate_zone;
use crate::world::World;

#[derive(Clone)]
struct AppState {
    world: SharedWorld,
    bus: Bus,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .with_max_level(Level::INFO)
        .init();

    let world: SharedWorld = Arc::new(RwLock::new(World::new()));
    let bus = Bus::new(256);
    let state = AppState {
        world: world.clone(),
        bus: bus.clone(),
    };

    // Authoritative fixed-tick simulation + snapshot broadcast.
    tokio::spawn(async move {
        let mut interval =
            tokio::time::interval(Duration::from_secs_f32(TICK_DT));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            let snapshot = {
                let mut w = world.write().await;
                let zone = w.primary_zone();
                simulate_zone(zone);
                ServerMessage::Snapshot {
                    tick: zone.tick,
                    players: zone.snapshot_players(),
                }
            };
            let _ = bus.tx.send(snapshot);
        }
    });

    let client_dir = resolve_client_dir();
    info!("serving client assets from {}", client_dir.display());

    let index = client_dir.join("index.html");
    let static_files = ServeDir::new(&client_dir)
        .append_index_html_on_directories(true)
        .not_found_service(ServeFile::new(index));

    let app = Router::new()
        .route("/ws", get(ws_handler))
        .route("/health", get(|| async { "ok" }))
        .fallback_service(static_files)
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods(Any)
                .allow_headers(Any),
        )
        .with_state(state);

    let addr = SocketAddr::from(([0, 0, 0, 0], 8080));
    info!("Lightbringer Phase 0 listening on http://{addr}  (ws://{addr}/ws)");
    info!("tick rate: {TICK_RATE} Hz");

    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("bind 8080");
    axum::serve(listener, app).await.expect("server");
}

async fn ws_handler(ws: WebSocketUpgrade, State(state): State<AppState>) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, state.world, state.bus))
}

fn resolve_client_dir() -> PathBuf {
    // Prefer the Vite production build; fall back to client/ for empty scaffolds.
    let candidates = [
        PathBuf::from("../client/dist"),
        PathBuf::from("client/dist"),
        PathBuf::from("../client"),
        PathBuf::from("client"),
    ];
    for path in candidates {
        if path.exists() {
            return path
                .canonicalize()
                .unwrap_or(path);
        }
    }
    PathBuf::from("../client/dist")
}
