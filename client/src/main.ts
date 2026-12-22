import * as THREE from 'three';
import { AvatarRegistry } from './avatar';
import { OrbitCamera } from './camera';
import { Hud } from './hud';
import { InputManager } from './input';
import { GameSocket } from './network';
import { PredictionController } from './prediction';
import type { PlayerState } from './protocol';
import { createWorldScene } from './sceneWorld';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hud = new Hud();
const input = new InputManager(canvas);
const prediction = new PredictionController();

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const { scene } = createWorldScene();
const orbit = new OrbitCamera(window.innerWidth / window.innerHeight);
const avatars = new AvatarRegistry(scene);

let localId: string | null = null;
const localPos = new THREE.Vector3();
const playerName = `Player${Math.floor(Math.random() * 900 + 100)}`;

const net = new GameSocket(
  {
    onWelcome: (playerId) => {
      localId = playerId;
      avatars.promoteLocal(playerId);
      console.info(`[lightbringer] joined as ${playerId}`);
    },
    onSnapshot: (_tick, players) => {
      applySnapshot(players);
    },
    onPlayerJoined: (player) => {
      if (player.id !== localId) {
        avatars.ensure(player, localId);
        avatars.setRemoteTarget(player);
      }
    },
    onPlayerLeft: (playerId) => {
      avatars.remove(playerId);
      hud.setPlayerCount(avatars.count());
    },
    onConnectionChange: (connected) => {
      hud.setConnection(connected);
      if (!connected) {
        hud.setPing(null);
      }
    },
    onPing: (ms) => hud.setPing(ms),
  },
  playerName,
);

function applySnapshot(players: PlayerState[]): void {
  for (const p of players) {
    if (p.id === localId) {
      avatars.ensure(p, localId);
      prediction.reconcile(p);
    } else {
      avatars.ensure(p, localId);
      avatars.setRemoteTarget(p);
    }
  }
  // Remove ghosts not in snapshot (belt-and-suspenders vs player_left).
  // Snapshot is authoritative for presence.
  hud.setPlayerCount(players.length || avatars.count());
}

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  orbit.resize(w, h);
});

net.connect();

let last = performance.now();
let sendAccumulator = 0;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  const move = input.consumeMove();
  // Facing follows camera yaw so WASD is camera-relative.
  const pending = prediction.step(move, input.yaw, dt);

  sendAccumulator += dt;
  // Send input at ~tick rate; coalescing keeps bandwidth low.
  if (sendAccumulator >= 1 / 20) {
    sendAccumulator = 0;
    net.send({
      type: 'input',
      seq: pending.seq,
      forward: pending.forward,
      strafe: pending.strafe,
      yaw: pending.yaw,
      jump: pending.jump,
      sprint: pending.sprint,
    });
  }

  localPos.set(
    prediction.state.position.x,
    prediction.state.position.y,
    prediction.state.position.z,
  );

  if (localId) {
    let localAvatar = avatars.get(localId);
    if (!localAvatar) {
      localAvatar = avatars.ensure(
        {
          id: localId,
          name: playerName,
          position: prediction.state.position,
          velocity: prediction.state.velocity,
          yaw: prediction.state.yaw,
          grounded: prediction.state.grounded,
          last_processed_seq: pending.seq,
        },
        localId,
      );
    }
    avatars.applyLocal(localId, localPos, prediction.state.yaw);
  }

  avatars.updateRemotes(dt);

  const camTarget = localPos.clone();
  camTarget.y += 0.2;
  orbit.update(camTarget, input, dt);

  hud.setPosition(localPos.x, localPos.y, localPos.z);

  renderer.render(scene, orbit.camera);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Surface unexpected errors in the HUD-friendly console for verification.
window.addEventListener('error', (e) => {
  console.error('[lightbringer] runtime error', e.error ?? e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[lightbringer] unhandled rejection', e.reason);
});
