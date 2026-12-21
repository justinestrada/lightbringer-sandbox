/** Shared wire protocol types (mirrors server/src/protocol.rs). */

export const PROTOCOL_VERSION = 1;
export const TICK_RATE = 20;
export const TICK_DT = 1 / TICK_RATE;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerState {
  id: string;
  name: string;
  position: Vec3;
  velocity: Vec3;
  yaw: number;
  grounded: boolean;
  last_processed_seq: number;
}

export type ClientMessage =
  | { type: 'join'; name: string }
  | {
      type: 'input';
      seq: number;
      forward: number;
      strafe: number;
      yaw: number;
      jump: boolean;
      sprint: boolean;
    }
  | { type: 'ping'; client_time: number };

export type ServerMessage =
  | {
      type: 'welcome';
      protocol: number;
      player_id: string;
      tick_rate: number;
      zone_id: string;
    }
  | { type: 'snapshot'; tick: number; players: PlayerState[] }
  | { type: 'player_joined'; player: PlayerState }
  | { type: 'player_left'; player_id: string }
  | { type: 'pong'; client_time: number; server_time: number }
  | { type: 'error'; message: string };

/** Keep in sync with server world constants. */
export const WALK_SPEED = 6;
export const SPRINT_SPEED = 10;
export const JUMP_SPEED = 8;
export const GRAVITY = 22;
export const GROUND_Y = 0;
export const WORLD_HALF_EXTENT = 40;
export const PLAYER_RADIUS = 0.4;

export const OBSTACLES = [
  { cx: 8, cz: 6, half: 1.2, height: 4 },
  { cx: -10, cz: 4, half: 1.5, height: 5 },
  { cx: 0, cz: -12, half: 2, height: 3.5 },
  { cx: 14, cz: -8, half: 1, height: 6 },
  { cx: -6, cz: -6, half: 1.3, height: 4.5 },
  { cx: 4, cz: 14, half: 1.8, height: 3 },
  { cx: -14, cz: 12, half: 1.1, height: 5.5 },
] as const;
