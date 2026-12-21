//! Zone / world state designed for future sharding.
//! Phase 0 uses a single zone; the ZoneId + player map pattern scales to multi-zone later.

use std::collections::HashMap;
use uuid::Uuid;

use crate::protocol::{PlayerState, Vec3};

pub const ZONE_ID: &str = "sanctum_plaza";
pub const WORLD_HALF_EXTENT: f32 = 40.0;
pub const PLAYER_RADIUS: f32 = 0.4;
pub const WALK_SPEED: f32 = 6.0;
pub const SPRINT_SPEED: f32 = 10.0;
pub const JUMP_SPEED: f32 = 8.0;
pub const GRAVITY: f32 = 22.0;
pub const GROUND_Y: f32 = 0.0;

/// Simple axis-aligned pillars used as both visual landmarks and collision.
#[derive(Debug, Clone, Copy)]
pub struct Obstacle {
    pub min_x: f32,
    pub max_x: f32,
    pub min_z: f32,
    pub max_z: f32,
    pub height: f32,
}

impl Obstacle {
    pub const fn aabb(cx: f32, cz: f32, half: f32, height: f32) -> Self {
        Self {
            min_x: cx - half,
            max_x: cx + half,
            min_z: cz - half,
            max_z: cz + half,
            height,
        }
    }
}

pub fn default_obstacles() -> Vec<Obstacle> {
    vec![
        Obstacle::aabb(8.0, 6.0, 1.2, 4.0),
        Obstacle::aabb(-10.0, 4.0, 1.5, 5.0),
        Obstacle::aabb(0.0, -12.0, 2.0, 3.5),
        Obstacle::aabb(14.0, -8.0, 1.0, 6.0),
        Obstacle::aabb(-6.0, -6.0, 1.3, 4.5),
        Obstacle::aabb(4.0, 14.0, 1.8, 3.0),
        Obstacle::aabb(-14.0, 12.0, 1.1, 5.5),
    ]
}

#[derive(Debug)]
pub struct Player {
    pub id: Uuid,
    pub name: String,
    pub position: Vec3,
    pub velocity: Vec3,
    pub yaw: f32,
    pub grounded: bool,
    pub last_processed_seq: u32,
    pub input_forward: f32,
    pub input_strafe: f32,
    pub input_jump: bool,
    pub input_sprint: bool,
}

impl Player {
    pub fn spawn(id: Uuid, name: String, index: usize) -> Self {
        // Spread spawns around the plaza so multiple tabs don't stack.
        let angle = index as f32 * std::f32::consts::TAU / 8.0;
        let radius = 3.0;
        Self {
            id,
            name,
            position: Vec3::new(angle.cos() * radius, GROUND_Y, angle.sin() * radius),
            velocity: Vec3::ZERO,
            yaw: angle + std::f32::consts::PI,
            grounded: true,
            last_processed_seq: 0,
            input_forward: 0.0,
            input_strafe: 0.0,
            input_jump: false,
            input_sprint: false,
        }
    }

    pub fn to_state(&self) -> PlayerState {
        PlayerState {
            id: self.id,
            name: self.name.clone(),
            position: self.position,
            velocity: self.velocity,
            yaw: self.yaw,
            grounded: self.grounded,
            last_processed_seq: self.last_processed_seq,
        }
    }
}

/// A zone is the unit of future sharding: each zone owns its players and static geometry.
#[derive(Debug)]
pub struct Zone {
    pub id: String,
    pub players: HashMap<Uuid, Player>,
    pub obstacles: Vec<Obstacle>,
    pub tick: u64,
}

impl Zone {
    pub fn new(id: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            players: HashMap::new(),
            obstacles: default_obstacles(),
            tick: 0,
        }
    }

    pub fn add_player(&mut self, name: String) -> PlayerState {
        let id = Uuid::new_v4();
        let index = self.players.len();
        let player = Player::spawn(id, name, index);
        let state = player.to_state();
        self.players.insert(id, player);
        state
    }

    pub fn remove_player(&mut self, id: Uuid) -> bool {
        self.players.remove(&id).is_some()
    }

    pub fn snapshot_players(&self) -> Vec<PlayerState> {
        self.players.values().map(Player::to_state).collect()
    }
}

/// Top-level world container — Phase 0 holds one zone; later phases add many.
#[derive(Debug)]
pub struct World {
    pub zones: HashMap<String, Zone>,
}

impl World {
    pub fn new() -> Self {
        let mut zones = HashMap::new();
        zones.insert(ZONE_ID.to_string(), Zone::new(ZONE_ID));
        Self { zones }
    }

    pub fn primary_zone(&mut self) -> &mut Zone {
        self.zones.get_mut(ZONE_ID).expect("primary zone missing")
    }
}
