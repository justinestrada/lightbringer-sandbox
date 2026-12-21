//! WebSocket session handling and broadcast fan-out.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
use tokio::sync::{broadcast, mpsc, RwLock};
use tracing::{info, warn};
use uuid::Uuid;

use crate::protocol::{ClientMessage, ServerMessage};
use crate::world::World;

pub type SharedWorld = Arc<RwLock<World>>;

#[derive(Clone)]
pub struct Bus {
    pub tx: broadcast::Sender<ServerMessage>,
}

impl Bus {
    pub fn new(capacity: usize) -> Self {
        let (tx, _) = broadcast::channel(capacity);
        Self { tx }
    }
}

pub async fn handle_socket(socket: WebSocket, world: SharedWorld, bus: Bus) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let (out_tx, mut out_rx) = mpsc::unbounded_channel::<ServerMessage>();

    // Writer task: multiplexes personal replies + world broadcasts.
    let mut broadcast_rx = bus.tx.subscribe();
    let writer = tokio::spawn(async move {
        loop {
            tokio::select! {
                msg = out_rx.recv() => {
                    match msg {
                        Some(m) => {
                            if send_json(&mut ws_tx, &m).await.is_err() {
                                break;
                            }
                        }
                        None => break,
                    }
                }
                msg = broadcast_rx.recv() => {
                    match msg {
                        Ok(m) => {
                            if send_json(&mut ws_tx, &m).await.is_err() {
                                break;
                            }
                        }
                        Err(broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(broadcast::error::RecvError::Closed) => break,
                    }
                }
            }
        }
    });

    let mut player_id: Option<Uuid> = None;

    while let Some(Ok(msg)) = ws_rx.next().await {
        let text = match msg {
            Message::Text(t) => t.to_string(),
            Message::Close(_) => break,
            Message::Ping(p) => {
                let _ = out_tx.send(ServerMessage::Pong {
                    client_time: 0.0,
                    server_time: now_secs(),
                });
                let _ = p;
                continue;
            }
            _ => continue,
        };

        let parsed: ClientMessage = match serde_json::from_str(&text) {
            Ok(m) => m,
            Err(err) => {
                warn!("bad client message: {err}");
                let _ = out_tx.send(ServerMessage::Error {
                    message: "invalid message".into(),
                });
                continue;
            }
        };

        match parsed {
            ClientMessage::Join { name } => {
                if player_id.is_some() {
                    continue;
                }
                let clean = sanitize_name(&name);
                let (state, zone_id) = {
                    let mut w = world.write().await;
                    let zone = w.primary_zone();
                    let state = zone.add_player(clean);
                    (state, zone.id.clone())
                };
                player_id = Some(state.id);
                info!("player joined: {} ({}) in zone {zone_id}", state.name, state.id);

                let _ = out_tx.send(ServerMessage::Welcome {
                    protocol: crate::protocol::PROTOCOL_VERSION,
                    player_id: state.id,
                    tick_rate: crate::protocol::TICK_RATE,
                    zone_id,
                });

                let _ = bus.tx.send(ServerMessage::PlayerJoined { player: state });
            }
            ClientMessage::Input {
                seq,
                forward,
                strafe,
                yaw,
                jump,
                sprint,
            } => {
                let Some(pid) = player_id else { continue };
                let mut w = world.write().await;
                if let Some(player) = w.primary_zone().players.get_mut(&pid) {
                    if seq >= player.last_processed_seq {
                        player.last_processed_seq = seq;
                        player.input_forward = forward.clamp(-1.0, 1.0);
                        player.input_strafe = strafe.clamp(-1.0, 1.0);
                        player.yaw = yaw;
                        if jump {
                            player.input_jump = true;
                        }
                        player.input_sprint = sprint;
                    }
                }
            }
            ClientMessage::Ping { client_time } => {
                let _ = out_tx.send(ServerMessage::Pong {
                    client_time,
                    server_time: now_secs(),
                });
            }
        }
    }

    if let Some(pid) = player_id {
        {
            let mut w = world.write().await;
            w.primary_zone().remove_player(pid);
        }
        let _ = bus.tx.send(ServerMessage::PlayerLeft { player_id: pid });
        info!("player left: {pid}");
    }

    drop(out_tx);
    let _ = writer.await;
}

async fn send_json(
    tx: &mut futures_util::stream::SplitSink<WebSocket, Message>,
    msg: &ServerMessage,
) -> Result<(), axum::Error> {
    let json = serde_json::to_string(msg).unwrap_or_else(|_| "{}".into());
    tx.send(Message::Text(json.into())).await
}

fn sanitize_name(name: &str) -> String {
    let trimmed: String = name
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .take(16)
        .collect();
    if trimmed.is_empty() {
        "Wanderer".into()
    } else {
        trimmed
    }
}

fn now_secs() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}
