import * as THREE from 'three';
import { OBSTACLES, WORLD_HALF_EXTENT } from './protocol';

/** Builds the stylized plaza: ground, grid, sky, lights, landmark pillars. */
export function createWorldScene(): {
  scene: THREE.Scene;
  ground: THREE.Mesh;
} {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5d9);
  scene.fog = new THREE.Fog(0x87b5d9, 45, 120);

  // Soft gradient sky dome.
  const skyGeo = new THREE.SphereGeometry(180, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4e8fc4) },
      bottomColor: { value: new THREE.Color(0xd7e8f5) },
      offset: { value: 8 },
      exponent: { value: 0.55 },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
        float t = max(pow(max(h, 0.0), exponent), 0.0);
        gl_FragColor = vec4(mix(bottomColor, topColor, t), 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  const hemi = new THREE.HemisphereLight(0xd7e9ff, 0x3d4a38, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff2d8, 1.15);
  sun.position.set(28, 42, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 120;
  sun.shadow.camera.left = -50;
  sun.shadow.camera.right = 50;
  sun.shadow.camera.top = 50;
  sun.shadow.camera.bottom = -50;
  sun.shadow.bias = -0.0002;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xa8c4ff, 0.25);
  fill.position.set(-20, 12, -10);
  scene.add(fill);

  const size = WORLD_HALF_EXTENT * 2;
  const groundGeo = new THREE.PlaneGeometry(size, size, 1, 1);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x5f8a5a,
    roughness: 0.92,
    metalness: 0.05,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(size, 40, 0x8fb88a, 0x6e9a6a);
  grid.position.y = 0.02;
  const gridMat = grid.material as THREE.Material;
  gridMat.transparent = true;
  gridMat.opacity = 0.35;
  scene.add(grid);

  // Central plaza ring as an orientation landmark.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 4.6, 64),
    new THREE.MeshStandardMaterial({
      color: 0xd8c49a,
      roughness: 0.7,
      metalness: 0.1,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.receiveShadow = true;
  scene.add(ring);

  const pillarColors = [0xc4b49a, 0xa8b8c4, 0xb9a48a, 0x9eb0a4];
  OBSTACLES.forEach((ob, i) => {
    const geo = new THREE.BoxGeometry(ob.half * 2, ob.height, ob.half * 2);
    const mat = new THREE.MeshStandardMaterial({
      color: pillarColors[i % pillarColors.length],
      roughness: 0.78,
      metalness: 0.08,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(ob.cx, ob.height / 2, ob.cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Cap accent
    const cap = new THREE.Mesh(
      new THREE.BoxGeometry(ob.half * 2.25, 0.25, ob.half * 2.25),
      new THREE.MeshStandardMaterial({
        color: 0xe8dcc4,
        roughness: 0.6,
      }),
    );
    cap.position.set(ob.cx, ob.height + 0.12, ob.cz);
    cap.castShadow = true;
    scene.add(cap);
  });

  // Distant horizon mountains (simple silhouette).
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const dist = 70 + (i % 3) * 6;
    const h = 8 + (i % 4) * 3;
    const m = new THREE.Mesh(
      new THREE.ConeGeometry(10 + (i % 3) * 2, h, 4),
      new THREE.MeshStandardMaterial({
        color: 0x6d8598,
        roughness: 1,
        flatShading: true,
      }),
    );
    m.position.set(Math.cos(angle) * dist, h * 0.35, Math.sin(angle) * dist);
    m.rotation.y = angle;
    scene.add(m);
  }

  return { scene, ground };
}
