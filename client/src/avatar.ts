import * as THREE from 'three';
import type { PlayerState } from './protocol';

const LOCAL_COLOR = 0x3ecf8e;
const REMOTE_COLOR = 0x5b8def;

/** Simple stylized humanoid — readable silhouette, cheap to draw. */
export function createAvatar(isLocal: boolean): THREE.Group {
  const root = new THREE.Group();
  const color = isLocal ? LOCAL_COLOR : REMOTE_COLOR;

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.55,
    metalness: 0.15,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isLocal ? 0xe8fff4 : 0xdce8ff,
    roughness: 0.45,
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.7, 6, 12), bodyMat);
  torso.position.y = 1.05;
  torso.castShadow = true;
  root.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), accentMat);
  head.position.y = 1.75;
  head.castShadow = true;
  root.add(head);

  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.45, 4, 8), bodyMat);
  leftLeg.position.set(-0.16, 0.4, 0);
  leftLeg.castShadow = true;
  root.add(leftLeg);

  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.16;
  root.add(rightLeg);

  // Facing indicator
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x1a2230 }),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.75, -0.28);
  root.add(nose);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 24),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  root.userData.isLocal = isLocal;
  return root;
}

export class AvatarRegistry {
  private readonly map = new Map<string, THREE.Group>();
  private readonly remoteTargets = new Map<
    string,
    { pos: THREE.Vector3; yaw: number }
  >();

  constructor(private readonly scene: THREE.Scene) {}

  ensure(state: PlayerState, localId: string | null): THREE.Group {
    let avatar = this.map.get(state.id);
    if (!avatar) {
      avatar = createAvatar(state.id === localId);
      this.map.set(state.id, avatar);
      this.scene.add(avatar);
    }
    return avatar;
  }

  applyLocal(id: string, pos: THREE.Vector3, yaw: number): void {
    const avatar = this.map.get(id);
    if (!avatar) return;
    avatar.position.copy(pos);
    avatar.rotation.y = yaw;
  }

  setRemoteTarget(state: PlayerState): void {
    const avatar = this.ensure(state, null);
    // Re-tint if we previously created without knowing local id.
    if (avatar.userData.isLocal) return;
    let target = this.remoteTargets.get(state.id);
    if (!target) {
      target = {
        pos: new THREE.Vector3(state.position.x, state.position.y, state.position.z),
        yaw: state.yaw,
      };
      this.remoteTargets.set(state.id, target);
      avatar.position.copy(target.pos);
      avatar.rotation.y = target.yaw;
    } else {
      target.pos.set(state.position.x, state.position.y, state.position.z);
      target.yaw = state.yaw;
    }
  }

  remove(id: string): void {
    const avatar = this.map.get(id);
    if (avatar) {
      this.scene.remove(avatar);
      this.map.delete(id);
    }
    this.remoteTargets.delete(id);
  }

  updateRemotes(dt: number): void {
    const alpha = 1 - Math.exp(-14 * dt);
    for (const [id, target] of this.remoteTargets) {
      const avatar = this.map.get(id);
      if (!avatar || avatar.userData.isLocal) continue;
      avatar.position.lerp(target.pos, alpha);
      // Shortest-path yaw lerp
      let dy = target.yaw - avatar.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      avatar.rotation.y += dy * alpha;
    }
  }

  count(): number {
    return this.map.size;
  }

  get(id: string): THREE.Group | undefined {
    return this.map.get(id);
  }

  /** Mark which avatar is local after welcome arrives. */
  promoteLocal(localId: string): void {
    for (const [id, avatar] of this.map) {
      const shouldBeLocal = id === localId;
      if (avatar.userData.isLocal !== shouldBeLocal) {
        this.scene.remove(avatar);
        this.map.delete(id);
        this.remoteTargets.delete(id);
      }
    }
  }
}
