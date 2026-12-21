//! Client ↔ server message protocol for Phase 0.
//! Keep payloads small and versionable so later phases can extend without breaking clients.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const PROTOCOL_VERSION: u32 = 1;
pub const TICK_RATE: u32 = 20;
pub const TICK_DT: f32 = 1.0 / TICK_RATE as f32;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    pub const ZERO: Self = Self {
        x: 0.0,
        y: 0.0,
        z: 0.0,
    };

    pub fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClientMessage {
    /// Sent once after the socket opens so the server can attach a player.
    Join { name: String },
    /// Client input for a given sequence number (used for reconciliation later).
    Input {
        seq: u32,
        forward: f32,
        strafe: f32,
        yaw: f32,
        jump: bool,
        sprint: bool,
    },
    Ping { client_time: f64 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    Welcome {
        protocol: u32,
        player_id: Uuid,
        tick_rate: u32,
        zone_id: String,
    },
    /// Full world snapshot broadcast every tick.
    Snapshot {
        tick: u64,
        players: Vec<PlayerState>,
    },
    PlayerJoined {
        player: PlayerState,
    },
    PlayerLeft {
        player_id: Uuid,
    },
    Pong {
        client_time: f64,
        server_time: f64,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayerState {
    pub id: Uuid,
    pub name: String,
    pub position: Vec3,
    pub velocity: Vec3,
    pub yaw: f32,
    pub grounded: bool,
    /// Last processed input sequence for this player (client prediction).
    pub last_processed_seq: u32,
}
