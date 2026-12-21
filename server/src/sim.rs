//! Fixed-tick authoritative simulation.
//! Movement math is intentionally simple and deterministic so the client can
//! mirror it for prediction and later ECS systems can own the same rules.

use crate::protocol::TICK_DT;
use crate::world::{
    Obstacle, Player, Zone, GRAVITY, GROUND_Y, JUMP_SPEED, PLAYER_RADIUS, SPRINT_SPEED,
    WALK_SPEED, WORLD_HALF_EXTENT,
};

pub fn simulate_zone(zone: &mut Zone) {
    zone.tick = zone.tick.wrapping_add(1);
    let obstacles = zone.obstacles.clone();
    for player in zone.players.values_mut() {
        integrate_player(player, &obstacles, TICK_DT);
    }
}

fn integrate_player(player: &mut Player, obstacles: &[Obstacle], dt: f32) {
    let speed = if player.input_sprint {
        SPRINT_SPEED
    } else {
        WALK_SPEED
    };

    let forward = player.input_forward.clamp(-1.0, 1.0);
    let strafe = player.input_strafe.clamp(-1.0, 1.0);

    // Camera-relative: yaw matches orbit camera (offset at sin/cos behind the player).
    // Forward walks toward the camera look direction; strafe along camera right.
    let sin_yaw = player.yaw.sin();
    let cos_yaw = player.yaw.cos();
    let mut wish_x = -sin_yaw * forward + cos_yaw * strafe;
    let mut wish_z = -cos_yaw * forward - sin_yaw * strafe;

    let wish_len = (wish_x * wish_x + wish_z * wish_z).sqrt();
    if wish_len > 1.0 {
        wish_x /= wish_len;
        wish_z /= wish_len;
    }

    player.velocity.x = wish_x * speed;
    player.velocity.z = wish_z * speed;

    if player.input_jump && player.grounded {
        player.velocity.y = JUMP_SPEED;
        player.grounded = false;
        player.input_jump = false;
    }

    if !player.grounded {
        player.velocity.y -= GRAVITY * dt;
    }

    let mut next = player.position;
    next.x += player.velocity.x * dt;
    next.z += player.velocity.z * dt;
    next.y += player.velocity.y * dt;

    // Soft world bounds.
    next.x = next.x.clamp(-WORLD_HALF_EXTENT, WORLD_HALF_EXTENT);
    next.z = next.z.clamp(-WORLD_HALF_EXTENT, WORLD_HALF_EXTENT);

    resolve_obstacles(&mut next, obstacles);

    if next.y <= GROUND_Y {
        next.y = GROUND_Y;
        player.velocity.y = 0.0;
        player.grounded = true;
    } else {
        player.grounded = false;
    }

    player.position = next;
}

fn resolve_obstacles(pos: &mut crate::protocol::Vec3, obstacles: &[Obstacle]) {
    for ob in obstacles {
        if pos.y > ob.height {
            continue;
        }

        let closest_x = pos.x.clamp(ob.min_x, ob.max_x);
        let closest_z = pos.z.clamp(ob.min_z, ob.max_z);
        let dx = pos.x - closest_x;
        let dz = pos.z - closest_z;
        let dist_sq = dx * dx + dz * dz;
        let r = PLAYER_RADIUS;
        if dist_sq < r * r {
            if dist_sq < 1e-6 {
                // Push out along the shortest AABB axis.
                let left = (pos.x - ob.min_x).abs();
                let right = (ob.max_x - pos.x).abs();
                let near = (pos.z - ob.min_z).abs();
                let far = (ob.max_z - pos.z).abs();
                let min_pen = left.min(right).min(near).min(far);
                if min_pen == left {
                    pos.x = ob.min_x - r;
                } else if min_pen == right {
                    pos.x = ob.max_x + r;
                } else if min_pen == near {
                    pos.z = ob.min_z - r;
                } else {
                    pos.z = ob.max_z + r;
                }
            } else {
                let dist = dist_sq.sqrt();
                let push = (r - dist) / dist;
                pos.x += dx * push;
                pos.z += dz * push;
            }
        }
    }
}
