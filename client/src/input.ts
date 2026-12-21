/** Keyboard + pointer input for movement and camera orbit. */

export interface MoveInput {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private jumpQueued = false;

  yaw = 0;
  pitch = 0.35;
  distance = 8;
  looking = false;

  private readonly minPitch = 0.08;
  private readonly maxPitch = 1.35;
  private readonly minDistance = 3;
  private readonly maxDistance = 18;

  private dragging = false;
  private pointerLocked = false;
  private lastX = 0;
  private lastY = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointermove', this.onPointerMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  consumeMove(): MoveInput {
    const forward =
      (this.pressed('KeyW', 'ArrowUp') ? 1 : 0) -
      (this.pressed('KeyS', 'ArrowDown') ? 1 : 0);
    const strafe =
      (this.pressed('KeyD', 'ArrowRight') ? 1 : 0) -
      (this.pressed('KeyA', 'ArrowLeft') ? 1 : 0);
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    return { forward, strafe, jump, sprint };
  }

  private pressed(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'Space') {
      e.preventDefault();
      this.jumpQueued = true;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button === 2) {
      this.dragging = true;
      this.looking = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    } else if (e.button === 0) {
      void this.canvas.requestPointerLock();
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.button === 2) {
      this.dragging = false;
      this.looking = this.pointerLocked;
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const sens = 0.005;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = clamp(
        this.pitch + e.movementY * sens,
        this.minPitch,
        this.maxPitch,
      );
      return;
    }
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch + dy * sens, this.minPitch, this.maxPitch);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.distance = clamp(
      this.distance + e.deltaY * 0.01,
      this.minDistance,
      this.maxDistance,
    );
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.looking = this.pointerLocked || this.dragging;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
