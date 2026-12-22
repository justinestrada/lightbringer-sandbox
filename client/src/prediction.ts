import {
  GRAVITY,
  GROUND_Y,
  JUMP_SPEED,
  OBSTACLES,
  PLAYER_RADIUS,
  SPRINT_SPEED,
  TICK_DT,
  WALK_SPEED,
  WORLD_HALF_EXTENT,
  type PlayerState,
  type Vec3,
} from './protocol';
import type { MoveInput } from './input';

export interface PredictedState {
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  grounded: boolean;
}

interface PendingInput {
  seq: number;
  forward: number;
  strafe: number;
  yaw: number;
  jump: boolean;
  sprint: boolean;
}

/** Client-side prediction + reconciliation against authoritative snapshots. */
export class PredictionController {
  state: PredictedState = {
    position: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    grounded: true,
  };

  private seq = 0;
  private pending: PendingInput[] = [];
  private initialized = false;

  get nextSeq(): number {
    return this.seq + 1;
  }

  /** Apply one render-frame of local prediction (sub-tick). */
  step(move: MoveInput, cameraYaw: number, dt: number): PendingInput {
    this.seq += 1;
    const input: PendingInput = {
      seq: this.seq,
      forward: move.forward,
      strafe: move.strafe,
      yaw: cameraYaw,
      jump: move.jump,
      sprint: move.sprint,
    };
    this.pending.push(input);
    // Cap history so reconnects / stalls don't grow forever.
    if (this.pending.length > 120) {
      this.pending.splice(0, this.pending.length - 120);
    }
    integrate(this.state, input, dt);
    return input;
  }

  /** Snap / reconcile when the server confirms our entity. */
  reconcile(server: PlayerState): void {
    if (!this.initialized) {
      this.state = {
        position: { ...server.position },
        velocity: { ...server.velocity },
        yaw: server.yaw,
        grounded: server.grounded,
      };
      this.initialized = true;
      this.pending = [];
      return;
    }

    // Drop acknowledged inputs.
    this.pending = this.pending.filter((p) => p.seq > server.last_processed_seq);

    const auth: PredictedState = {
      position: { ...server.position },
      velocity: { ...server.velocity },
      yaw: server.yaw,
      grounded: server.grounded,
    };

    // Replay unacked inputs with fixed tick dt (matches server).
    for (const input of this.pending) {
      integrate(auth, input, TICK_DT);
    }

    // Soft correction — avoid visible snaps for small errors.
    const dx = auth.position.x - this.state.position.x;
    const dy = auth.position.y - this.state.position.y;
    const dz = auth.position.z - this.state.position.z;
    const err = Math.hypot(dx, dy, dz);
    if (err > 2.5) {
      this.state = auth;
    } else if (err > 0.02) {
      this.state.position.x += dx * 0.35;
      this.state.position.y += dy * 0.35;
      this.state.position.z += dz * 0.35;
      this.state.velocity = { ...auth.velocity };
      this.state.grounded = auth.grounded;
    }
    this.state.yaw = auth.yaw;
  }
}

function integrate(
  state: PredictedState,
  input: Pick<PendingInput, 'forward' | 'strafe' | 'yaw' | 'jump' | 'sprint'>,
  dt: number,
): void {
  const speed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
  const forward = clamp(input.forward, -1, 1);
  const strafe = clamp(input.strafe, -1, 1);

  const sinYaw = Math.sin(input.yaw);
  const cosYaw = Math.cos(input.yaw);
  let wishX = -sinYaw * forward + cosYaw * strafe;
  let wishZ = -cosYaw * forward - sinYaw * strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  if (wishLen > 1) {
    wishX /= wishLen;
    wishZ /= wishLen;
  }

  state.velocity.x = wishX * speed;
  state.velocity.z = wishZ * speed;
  state.yaw = input.yaw;

  if (input.jump && state.grounded) {
    state.velocity.y = JUMP_SPEED;
    state.grounded = false;
  }

  if (!state.grounded) {
    state.velocity.y -= GRAVITY * dt;
  }

  let x = state.position.x + state.velocity.x * dt;
  let y = state.position.y + state.velocity.y * dt;
  let z = state.position.z + state.velocity.z * dt;

  x = clamp(x, -WORLD_HALF_EXTENT, WORLD_HALF_EXTENT);
  z = clamp(z, -WORLD_HALF_EXTENT, WORLD_HALF_EXTENT);

  ({ x, z } = resolveObstacles(x, y, z));

  if (y <= GROUND_Y) {
    y = GROUND_Y;
    state.velocity.y = 0;
    state.grounded = true;
  } else {
    state.grounded = false;
  }

  state.position.x = x;
  state.position.y = y;
  state.position.z = z;
}

function resolveObstacles(
  x: number,
  y: number,
  z: number,
): { x: number; z: number } {
  for (const ob of OBSTACLES) {
    if (y > ob.height) continue;
    const minX = ob.cx - ob.half;
    const maxX = ob.cx + ob.half;
    const minZ = ob.cz - ob.half;
    const maxZ = ob.cz + ob.half;
    const closestX = clamp(x, minX, maxX);
    const closestZ = clamp(z, minZ, maxZ);
    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;
    const r = PLAYER_RADIUS;
    if (distSq >= r * r) continue;
    if (distSq < 1e-6) {
      const left = Math.abs(x - minX);
      const right = Math.abs(maxX - x);
      const near = Math.abs(z - minZ);
      const far = Math.abs(maxZ - z);
      const minPen = Math.min(left, right, near, far);
      if (minPen === left) x = minX - r;
      else if (minPen === right) x = maxX + r;
      else if (minPen === near) z = minZ - r;
      else z = maxZ + r;
    } else {
      const dist = Math.sqrt(distSq);
      const push = (r - dist) / dist;
      x += dx * push;
      z += dz * push;
    }
  }
  return { x, z };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
