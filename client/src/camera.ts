import * as THREE from 'three';
import type { InputManager } from './input';

/** Smooth third-person orbit camera with pitch/yaw clamps and ground clearance. */
export class OrbitCamera {
  readonly camera: THREE.PerspectiveCamera;
  private readonly desired = new THREE.Vector3();
  private readonly current = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private readonly targetSmooth = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.1, 250);
    this.camera.position.set(0, 6, 10);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
  }

  update(target: THREE.Vector3, input: InputManager, dt: number): void {
    this.targetSmooth.lerp(target, 1 - Math.exp(-10 * dt));

    const { yaw, pitch, distance } = input;
    const horizontal = distance * Math.cos(pitch);
    const vertical = distance * Math.sin(pitch);

    this.desired.set(
      this.targetSmooth.x + Math.sin(yaw) * horizontal,
      this.targetSmooth.y + 1.4 + vertical,
      this.targetSmooth.z + Math.cos(yaw) * horizontal,
    );

    // Keep the camera above the ground plane with a small cushion.
    this.desired.y = Math.max(this.desired.y, 0.6);

    const follow = 1 - Math.exp(-12 * dt);
    this.current.lerp(this.desired, follow);
    this.camera.position.copy(this.current);

    this.lookAt.copy(this.targetSmooth);
    this.lookAt.y += 1.2;
    this.camera.lookAt(this.lookAt);
  }
}
