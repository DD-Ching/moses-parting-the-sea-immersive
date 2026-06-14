import "./styles.css";
import * as THREE from "three";

const canvas = document.querySelector("#scene");
const root = document.querySelector("#experience");

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06101a);
scene.fog = new THREE.FogExp2(0x10263a, 0.016);

const camera = new THREE.PerspectiveCamera(
  64,
  window.innerWidth / window.innerHeight,
  0.1,
  520,
);
camera.position.set(0, 3.2, 18);

const clock = new THREE.Clock();
const pointer = new THREE.Vector2();
const targetPointer = new THREE.Vector2();
let scrollIntent = 0;
let heroFade = 0;

const palette = {
  foam: new THREE.Color(0xdff9ff),
  waterDeep: new THREE.Color(0x063f58),
  waterGlow: new THREE.Color(0x2fc7de),
  dawn: new THREE.Color(0xffc772),
  torch: new THREE.Color(0xff8237),
  robe: new THREE.Color(0x98765d),
  linen: new THREE.Color(0xe6d7ad),
  crimson: new THREE.Color(0x7e2835),
};

const sandTexture = makeNoiseTexture(512, [
  [30, 27, 22],
  [98, 79, 54],
  [177, 140, 82],
  [223, 185, 115],
]);
sandTexture.colorSpace = THREE.SRGBColorSpace;
sandTexture.wrapS = THREE.RepeatWrapping;
sandTexture.wrapT = THREE.RepeatWrapping;
sandTexture.repeat.set(10, 32);

const foamTexture = makeFoamTexture(512);
foamTexture.colorSpace = THREE.SRGBColorSpace;
foamTexture.wrapS = THREE.RepeatWrapping;
foamTexture.wrapT = THREE.RepeatWrapping;
foamTexture.repeat.set(1, 5);

const chaseGlowTexture = makeGlowTexture(256);
chaseGlowTexture.colorSpace = THREE.SRGBColorSpace;

const waterMaterial = new THREE.ShaderMaterial({
  transparent: true,
  side: THREE.DoubleSide,
  depthWrite: false,
  uniforms: {
    uTime: { value: 0 },
    uSide: { value: 1 },
    uFoam: { value: foamTexture },
    uDeep: { value: palette.waterDeep },
    uGlow: { value: palette.waterGlow },
    uFoamColor: { value: palette.foam },
    uDawn: { value: palette.dawn },
  },
  vertexShader: `
    uniform float uTime;
    uniform float uSide;
    varying vec2 vUv;
    varying float vHeight;
    varying float vRim;
    varying float vFoam;

    float wave(vec3 p, float scale, float speed) {
      return sin((p.z * scale) + uTime * speed) * 0.5 + 0.5;
    }

    void main() {
      vUv = uv;
      vec3 p = position;
      float rise = smoothstep(-150.0, -18.0, p.z);
      float crest = smoothstep(0.62, 1.0, uv.y);
      float depthWave = sin(p.z * 0.18 + uTime * 1.7) * 0.55;
      float crossWave = sin((uv.y * 15.0) + (p.z * 0.08) - uTime * 2.1) * 0.65;
      float surge = (depthWave + crossWave) * (0.45 + crest * 0.85);
      p.x += uSide * (surge + crest * (1.7 + sin(uTime * 1.4 + p.z * 0.08) * 0.45));
      p.y += sin(p.z * 0.12 + uTime * 2.3) * 0.18 * (0.2 + uv.y);
      p.y += pow(uv.y, 2.4) * 3.2;
      vHeight = uv.y;
      vRim = crest;
      vFoam = wave(p, 0.31, 2.4) * crest + wave(p, 0.08, 0.8) * 0.35;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform sampler2D uFoam;
    uniform vec3 uDeep;
    uniform vec3 uGlow;
    uniform vec3 uFoamColor;
    uniform vec3 uDawn;
    varying vec2 vUv;
    varying float vHeight;
    varying float vRim;
    varying float vFoam;

    void main() {
      vec2 movingUv = vec2(vUv.x * 1.7 + sin(vUv.y * 7.0) * 0.05, vUv.y * 1.4 - uTime * 0.055);
      float foam = texture2D(uFoam, movingUv).r;
      float sideGlow = smoothstep(0.0, 0.25, vHeight) * (1.0 - smoothstep(0.78, 1.0, vHeight));
      vec3 color = mix(uDeep, uGlow, sideGlow * 0.65 + foam * 0.34);
      color = mix(color, uFoamColor, smoothstep(0.57, 1.0, foam * vFoam));
      color = mix(color, uDawn, smoothstep(0.0, 0.22, vUv.x) * 0.18);
      float alpha = 0.68 + vHeight * 0.18 + smoothstep(0.72, 1.0, foam) * 0.14;
      gl_FragColor = vec4(color, alpha);
    }
  `,
});

const groundMaterial = new THREE.MeshStandardMaterial({
  map: sandTexture,
  roughness: 0.88,
  metalness: 0.02,
  color: 0xb78f59,
});

const foamMaterial = new THREE.MeshBasicMaterial({
  map: foamTexture,
  color: 0xcff9ff,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const mistMaterial = new THREE.MeshBasicMaterial({
  color: 0xb7f2ff,
  transparent: true,
  opacity: 0.09,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});

const torchMaterial = new THREE.MeshBasicMaterial({
  color: palette.torch,
  transparent: true,
  opacity: 0.92,
  blending: THREE.AdditiveBlending,
});

const crowdMaterials = [
  new THREE.MeshStandardMaterial({ color: palette.robe, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: palette.linen, roughness: 0.86 }),
  new THREE.MeshStandardMaterial({ color: 0x405d66, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ color: 0xc29b64, roughness: 0.88 }),
];

const pursuerMaterial = new THREE.MeshStandardMaterial({
  color: palette.crimson,
  roughness: 0.78,
  metalness: 0.08,
});

const blackMaterial = new THREE.MeshStandardMaterial({
  color: 0x15100d,
  roughness: 0.85,
});

const lightDawn = new THREE.HemisphereLight(0x8ad8ff, 0x51351e, 1.15);
scene.add(lightDawn);

const moon = new THREE.DirectionalLight(0x98d7ff, 2.2);
moon.position.set(-22, 34, 16);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.near = 1;
moon.shadow.camera.far = 110;
moon.shadow.camera.left = -42;
moon.shadow.camera.right = 42;
moon.shadow.camera.top = 42;
moon.shadow.camera.bottom = -42;
scene.add(moon);

const dawnLight = new THREE.PointLight(0xffb35f, 16, 145, 1.5);
dawnLight.position.set(0, 12, -130);
scene.add(dawnLight);

const torchLight = new THREE.PointLight(0xff6f31, 8.5, 70, 1.6);
torchLight.position.set(0, 4.2, 26);
scene.add(torchLight);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 340, 24, 160), groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.z = -74;
ground.receiveShadow = true;
scene.add(ground);

const pathCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 0.08, 28),
  new THREE.Vector3(-0.9, 0.08, -8),
  new THREE.Vector3(1.0, 0.08, -48),
  new THREE.Vector3(-0.4, 0.08, -94),
  new THREE.Vector3(0.7, 0.08, -144),
]);

const pathRibbon = makePathRibbon(pathCurve, 340, 8.8);
pathRibbon.material = new THREE.MeshStandardMaterial({
  color: 0xd9b26e,
  roughness: 0.86,
  map: sandTexture,
});
pathRibbon.receiveShadow = true;
scene.add(pathRibbon);

const waterGeometry = new THREE.PlaneGeometry(1, 1, 90, 170);
waterGeometry.rotateY(Math.PI / 2);
waterGeometry.scale(29, 31, 165);

const leftWater = new THREE.Mesh(waterGeometry, waterMaterial.clone());
leftWater.material.uniforms.uSide.value = -1;
leftWater.position.set(-13.3, 12, -67);
scene.add(leftWater);

const rightWater = new THREE.Mesh(waterGeometry, waterMaterial.clone());
rightWater.material.uniforms.uSide.value = 1;
rightWater.position.set(13.3, 12, -67);
scene.add(rightWater);

const upperSpray = new THREE.Group();
scene.add(upperSpray);
for (let i = 0; i < 42; i += 1) {
  const side = i % 2 === 0 ? -1 : 1;
  const spray = new THREE.Mesh(
    new THREE.PlaneGeometry(9 + Math.random() * 10, 3 + Math.random() * 5),
    mistMaterial.clone(),
  );
  spray.position.set(side * (11.5 + Math.random() * 6.5), 25 + Math.random() * 9, 26 - Math.random() * 175);
  spray.rotation.set(0, side * Math.PI * 0.5, (Math.random() - 0.5) * 0.45);
  spray.material.opacity = 0.035 + Math.random() * 0.07;
  spray.userData.speed = 0.4 + Math.random() * 0.7;
  upperSpray.add(spray);
}

const foamStrips = new THREE.Group();
scene.add(foamStrips);
for (let i = 0; i < 36; i += 1) {
  const side = i % 2 === 0 ? -1 : 1;
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 13), foamMaterial.clone());
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(side * (8.1 + Math.random() * 1.7), 0.09, 28 - Math.random() * 178);
  foam.rotation.z = side * (0.15 + Math.random() * 0.22);
  foam.material.opacity = 0.18 + Math.random() * 0.3;
  foam.userData.offset = Math.random() * Math.PI * 2;
  foamStrips.add(foam);
}

const starField = createStarField();
scene.add(starField);

const cloudField = createCloudField();
scene.add(cloudField);

const crowd = createCrowd();
scene.add(crowd.group);

const pursuers = createPursuers();
scene.add(pursuers.group);

const lanterns = createLanterns();
scene.add(lanterns.group);

const pursuerShadows = createPursuerShadows();
scene.add(pursuerShadows.group);

const foregroundCompanions = createForegroundCompanions();
scene.add(foregroundCompanions.group);

const birds = createBirds();
scene.add(birds);

const dust = createDust();
scene.add(dust.points);

const arkGlow = createDawnPortal();
scene.add(arkGlow);

const leader = createLeader();
scene.add(leader.group);

const cameraRig = new THREE.Group();
cameraRig.add(camera);
scene.add(cameraRig);

root.classList.add("is-ready");

window.addEventListener("pointermove", (event) => {
  targetPointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
  targetPointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
});

window.addEventListener(
  "wheel",
  (event) => {
    scrollIntent += Math.sign(event.deltaY) * 0.22;
    scrollIntent = THREE.MathUtils.clamp(scrollIntent, -1.5, 2.4);
  },
  { passive: true },
);

window.addEventListener("resize", onResize);

function animate() {
  const elapsed = clock.getElapsedTime();
  const delta = Math.min(clock.getDelta(), 0.045);

  waterMaterial.uniforms.uTime.value = elapsed;
  leftWater.material.uniforms.uTime.value = elapsed;
  rightWater.material.uniforms.uTime.value = elapsed;

  pointer.lerp(targetPointer, 0.045);
  scrollIntent *= 0.95;
  heroFade = THREE.MathUtils.clamp(heroFade + delta * 0.035, 0, 1);

  const progress = (elapsed * 0.025 + 0.09 + scrollIntent * 0.01) % 1;
  const curvePoint = pathCurve.getPointAt(Math.min(0.9, progress * 0.72));
  const lookPoint = pathCurve.getPointAt(Math.min(0.98, progress * 0.72 + 0.08));
  const stride = Math.sin(elapsed * 6.4) * 0.08 + Math.sin(elapsed * 2.3) * 0.05;

  cameraRig.position.set(curvePoint.x, 2.55 + stride, curvePoint.z + 7.5);
  cameraRig.rotation.y = THREE.MathUtils.lerp(cameraRig.rotation.y, pointer.x * -0.11, 0.04);
  cameraRig.rotation.x = THREE.MathUtils.lerp(cameraRig.rotation.x, pointer.y * -0.045, 0.04);
  camera.lookAt(lookPoint.x + pointer.x * 4, 4.4 + pointer.y * -1.2, lookPoint.z - 14);

  torchLight.position.set(Math.sin(elapsed * 0.5) * 3.8, 4.2 + Math.sin(elapsed * 5.4) * 0.25, cameraRig.position.z + 14);
  torchLight.intensity = 6.8 + Math.sin(elapsed * 7.5) * 1.9 + Math.sin(elapsed * 13.0) * 0.8;
  dawnLight.intensity = 13 + Math.sin(elapsed * 0.8) * 2.5;

  updateCrowd(crowd, elapsed, delta, cameraRig.position.z);
  updatePursuers(pursuers, elapsed, cameraRig.position.z);
  updateLanterns(lanterns, elapsed, cameraRig.position.z);
  updatePursuerShadows(pursuerShadows, elapsed, cameraRig.position.z);
  updateForegroundCompanions(foregroundCompanions, elapsed, cameraRig.position.z);
  updateDust(dust, elapsed, cameraRig.position.z);
  updateBirds(birds, elapsed);
  updateLeader(leader, elapsed);
  updateAtmosphere(elapsed, cameraRig.position.z);

  root.classList.toggle("is-deep", elapsed > 9);

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

animate();

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function makeNoiseTexture(size, colors) {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = size;
  canvasEl.height = size;
  const ctx = canvasEl.getContext("2d");
  const image = ctx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      const noise =
        Math.sin(x * 0.07) * 0.22 +
        Math.cos(y * 0.05) * 0.22 +
        Math.random() * 0.56 +
        Math.sin((x + y) * 0.018) * 0.28;
      const color = colors[Math.max(0, Math.min(colors.length - 1, Math.floor(noise * colors.length)))];
      image.data[i] = color[0] + Math.random() * 16;
      image.data[i + 1] = color[1] + Math.random() * 12;
      image.data[i + 2] = color[2] + Math.random() * 10;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return new THREE.CanvasTexture(canvasEl);
}

function makeFoamTexture(size) {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = size;
  canvasEl.height = size;
  const ctx = canvasEl.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, size);
  gradient.addColorStop(0, "rgba(255,255,255,0.92)");
  gradient.addColorStop(0.35, "rgba(168,239,255,0.34)");
  gradient.addColorStop(0.7, "rgba(255,255,255,0.58)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const radius = 1 + Math.random() * 8;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.18})`;
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvasEl);
}

function makeGlowTexture(size) {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = size;
  canvasEl.height = size;
  const ctx = canvasEl.getContext("2d");
  const gradient = ctx.createRadialGradient(size * 0.5, size * 0.54, 0, size * 0.5, size * 0.54, size * 0.5);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.22, "rgba(255,222,148,0.62)");
  gradient.addColorStop(0.52, "rgba(255,112,44,0.2)");
  gradient.addColorStop(1, "rgba(255,112,44,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvasEl);
}

function makePathRibbon(curve, segments, width) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(up, tangent).normalize();
    const breathingWidth = width + Math.sin(t * Math.PI * 7) * 0.9;
    const left = point.clone().addScaledVector(side, -breathingWidth * 0.5);
    const right = point.clone().addScaledVector(side, breathingWidth * 0.5);
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    uvs.push(0, t * 22, 1, t * 22);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry);
}

function createCrowd() {
  const group = new THREE.Group();
  const count = 86;
  const bodyGeometry = new THREE.CapsuleGeometry(0.25, 0.75, 4, 8);
  const headGeometry = new THREE.SphereGeometry(0.18, 10, 8);
  const staffGeometry = new THREE.CylinderGeometry(0.025, 0.025, 1.7, 6);
  const bodyMeshes = crowdMaterials.map((material) => {
    const mesh = new THREE.InstancedMesh(bodyGeometry, material, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });
  const heads = new THREE.InstancedMesh(
    headGeometry,
    new THREE.MeshStandardMaterial({ color: 0x8d603f, roughness: 0.9 }),
    count,
  );
  heads.castShadow = true;
  group.add(heads);

  const staffs = new THREE.InstancedMesh(
    staffGeometry,
    new THREE.MeshStandardMaterial({ color: 0x5b4328, roughness: 0.8 }),
    count,
  );
  staffs.castShadow = true;
  group.add(staffs);

  const people = [];
  const dummy = new THREE.Object3D();
  const laneWidth = 5.7;

  for (let i = 0; i < count; i += 1) {
    const z = 22 - Math.random() * 150;
    const lane = (Math.random() - 0.5) * laneWidth;
    const scale = 0.78 + Math.random() * 0.42;
    const materialIndex = Math.floor(Math.random() * bodyMeshes.length);
    people.push({
      z,
      lane,
      scale,
      speed: 5.6 + Math.random() * 2.4,
      phase: Math.random() * Math.PI * 2,
      materialIndex,
    });

    dummy.position.set(999, 999, 999);
    dummy.updateMatrix();
    for (let m = 0; m < bodyMeshes.length; m += 1) {
      bodyMeshes[m].setMatrixAt(i, dummy.matrix);
    }
  }

  return { group, people, bodyMeshes, heads, staffs, dummy };
}

function updateCrowd(crowd, elapsed, delta, cameraZ) {
  const { people, bodyMeshes, heads, staffs, dummy } = crowd;
  const hidden = new THREE.Matrix4().makeTranslation(999, 999, 999);

  for (const mesh of bodyMeshes) {
    for (let i = 0; i < people.length; i += 1) mesh.setMatrixAt(i, hidden);
  }

  people.forEach((person, i) => {
    person.z -= delta * person.speed;
    if (person.z < cameraZ - 95) {
      person.z = cameraZ + 35 + Math.random() * 38;
      person.lane = (Math.random() - 0.5) * 5.6;
    }
    const bob = Math.sin(elapsed * 8 + person.phase) * 0.055;
    const sway = Math.sin(elapsed * 3 + person.phase) * 0.12;
    const x = person.lane + Math.sin(person.z * 0.08) * 0.55;
    const z = person.z;

    dummy.position.set(x, 0.88 + bob, z);
    dummy.rotation.set(0.05 * Math.sin(elapsed * 5 + person.phase), sway, 0.04 * Math.sin(elapsed * 6 + person.phase));
    dummy.scale.set(person.scale, person.scale, person.scale);
    dummy.updateMatrix();
    bodyMeshes[person.materialIndex].setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 1.58 + bob, z);
    dummy.rotation.set(0, sway, 0);
    dummy.scale.setScalar(person.scale);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x + 0.28 * person.scale, 1.0, z + 0.09);
    dummy.rotation.set(0.24, sway + 0.2, 0.1 + Math.sin(elapsed * 6 + person.phase) * 0.08);
    dummy.scale.setScalar(person.scale);
    dummy.updateMatrix();
    staffs.setMatrixAt(i, dummy.matrix);
  });

  for (const mesh of bodyMeshes) mesh.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  staffs.instanceMatrix.needsUpdate = true;
}

function createPursuers() {
  const group = new THREE.Group();
  const count = 38;
  const geometry = new THREE.CapsuleGeometry(0.32, 0.9, 4, 8);
  const bodies = new THREE.InstancedMesh(geometry, pursuerMaterial, count);
  bodies.castShadow = true;
  group.add(bodies);

  const helmets = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.27, 0.36, 8),
    new THREE.MeshStandardMaterial({ color: 0x352322, roughness: 0.5, metalness: 0.35 }),
    count,
  );
  helmets.castShadow = true;
  group.add(helmets);

  const people = Array.from({ length: count }, (_, i) => ({
    lane: (Math.random() - 0.5) * 10,
    depth: 28 + i * 1.7 + Math.random() * 24,
    phase: Math.random() * Math.PI * 2,
    scale: 0.85 + Math.random() * 0.32,
  }));

  return { group, bodies, helmets, people, dummy: new THREE.Object3D() };
}

function updatePursuers(pursuers, elapsed, cameraZ) {
  const { bodies, helmets, people, dummy } = pursuers;
  people.forEach((person, i) => {
    const charge = 7 + Math.sin(elapsed * 0.42) * 2.8;
    const z = cameraZ + person.depth - charge;
    const x = person.lane + Math.sin(elapsed * 2.2 + person.phase) * 0.45;
    const bob = Math.abs(Math.sin(elapsed * 9 + person.phase)) * 0.11;
    dummy.position.set(x, 0.95 + bob, z);
    dummy.rotation.set(0.08, Math.sin(elapsed + person.phase) * 0.12, 0);
    dummy.scale.setScalar(person.scale);
    dummy.updateMatrix();
    bodies.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 1.75 + bob, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(person.scale);
    dummy.updateMatrix();
    helmets.setMatrixAt(i, dummy.matrix);
  });
  bodies.instanceMatrix.needsUpdate = true;
  helmets.instanceMatrix.needsUpdate = true;
}

function createLanterns() {
  const group = new THREE.Group();
  const count = 30;
  const flames = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 10, 8), torchMaterial, count);
  group.add(flames);
  const holders = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6), blackMaterial, count);
  group.add(holders);
  const lights = Array.from({ length: 5 }, (_, i) => {
    const light = new THREE.PointLight(0xff6f2a, 2.8, 24, 2);
    group.add(light);
    return light;
  });
  const points = Array.from({ length: count }, (_, i) => ({
    lane: (Math.random() - 0.5) * 11,
    depth: 22 + i * 2.6 + Math.random() * 22,
    phase: Math.random() * Math.PI * 2,
  }));
  return { group, flames, holders, lights, points, dummy: new THREE.Object3D() };
}

function updateLanterns(lanterns, elapsed, cameraZ) {
  const { flames, holders, lights, points, dummy } = lanterns;
  points.forEach((point, i) => {
    const z = cameraZ + point.depth - Math.sin(elapsed * 0.4) * 7;
    const x = point.lane + Math.sin(elapsed * 1.6 + point.phase) * 0.35;
    const y = 2.55 + Math.sin(elapsed * 8 + point.phase) * 0.16;

    dummy.position.set(x, y, z);
    const scale = 0.85 + Math.sin(elapsed * 13 + point.phase) * 0.22;
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    flames.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, y - 0.62, z);
    dummy.rotation.set(0.12, 0, 0.18);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    holders.setMatrixAt(i, dummy.matrix);
  });
  lights.forEach((light, i) => {
    const point = points[i * 4];
    light.position.set(point.lane, 2.6, cameraZ + point.depth - Math.sin(elapsed * 0.4) * 7);
    light.intensity = 1.9 + Math.sin(elapsed * 10 + point.phase) * 0.65;
  });
  flames.instanceMatrix.needsUpdate = true;
  holders.instanceMatrix.needsUpdate = true;
}

function createPursuerShadows() {
  const group = new THREE.Group();
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x050403,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xff7a35,
    map: chaseGlowTexture,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const shadowShape = new THREE.Shape();
  shadowShape.moveTo(-0.28, -1.5);
  shadowShape.quadraticCurveTo(-0.52, -0.5, -0.22, 0.46);
  shadowShape.quadraticCurveTo(-0.16, 1.18, 0, 1.36);
  shadowShape.quadraticCurveTo(0.16, 1.18, 0.22, 0.46);
  shadowShape.quadraticCurveTo(0.52, -0.5, 0.28, -1.5);
  shadowShape.lineTo(0.08, -1.88);
  shadowShape.lineTo(-0.08, -1.88);
  shadowShape.lineTo(-0.28, -1.5);
  const shadowGeometry = new THREE.ShapeGeometry(shadowShape);
  const glowGeometry = new THREE.PlaneGeometry(2.2, 5.2);

  const shadows = [];
  const glows = [];
  for (let i = 0; i < 18; i += 1) {
    const side = i % 2 === 0 ? -1 : 1;
    const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial.clone());
    shadow.userData = {
      side,
      phase: Math.random() * Math.PI * 2,
      depth: 7 + Math.random() * 58,
      lift: 3.3 + Math.random() * 4.8,
      scale: 1.7 + Math.random() * 2.6,
    };
    shadow.position.x = side * 12.82;
    shadow.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(shadow);
    shadows.push(shadow);

    const glow = new THREE.Mesh(glowGeometry, glowMaterial.clone());
    glow.userData = shadow.userData;
    glow.position.x = side * 12.7;
    glow.rotation.y = shadow.rotation.y;
    group.add(glow);
    glows.push(glow);
  }

  return { group, shadows, glows };
}

function updatePursuerShadows(pursuerShadows, elapsed, cameraZ) {
  pursuerShadows.shadows.forEach((shadow, i) => {
    const data = shadow.userData;
    const stride = Math.sin(elapsed * 5.8 + data.phase);
    shadow.position.set(data.side * 12.82, data.lift + stride * 0.24, cameraZ - data.depth);
    shadow.scale.set(data.scale * (1 + stride * 0.04), data.scale * (1.1 + Math.abs(stride) * 0.08), 1);
    shadow.material.opacity = 0.08 + Math.max(0, Math.sin(elapsed * 2.7 + data.phase)) * 0.18;

    const glow = pursuerShadows.glows[i];
    glow.position.set(data.side * 12.74, data.lift - 0.35, cameraZ - data.depth + 1.4);
    glow.scale.set(1.0 + Math.abs(stride) * 0.26, 1.0, 1);
    glow.material.opacity = 0.05 + Math.max(0, Math.sin(elapsed * 9.0 + data.phase)) * 0.2;
  });
}

function createForegroundCompanions() {
  const group = new THREE.Group();
  const bodyGeometry = new THREE.CapsuleGeometry(0.34, 0.95, 4, 10);
  const headGeometry = new THREE.SphereGeometry(0.21, 12, 8);
  const staffGeometry = new THREE.CylinderGeometry(0.027, 0.027, 1.95, 6);
  const placements = [
    { x: -2.9, z: -5.3, scale: 1.18, material: crowdMaterials[1], phase: 0.2 },
    { x: 2.65, z: -7.6, scale: 1.08, material: crowdMaterials[0], phase: 1.4 },
    { x: -1.65, z: -11.4, scale: 0.92, material: crowdMaterials[2], phase: 2.8 },
    { x: 3.35, z: -13.2, scale: 0.88, material: crowdMaterials[3], phase: 4.1 },
  ];

  const figures = placements.map((placement) => {
    const figure = new THREE.Group();
    const body = new THREE.Mesh(bodyGeometry, placement.material);
    body.castShadow = true;
    body.receiveShadow = true;
    const head = new THREE.Mesh(
      headGeometry,
      new THREE.MeshStandardMaterial({ color: 0x8d603f, roughness: 0.9 }),
    );
    head.castShadow = true;
    head.position.y = 0.82;
    const staff = new THREE.Mesh(
      staffGeometry,
      new THREE.MeshStandardMaterial({ color: 0x5b4328, roughness: 0.8 }),
    );
    staff.position.set(0.42, 0.05, 0.06);
    staff.rotation.z = 0.13;
    figure.add(body, head, staff);
    figure.userData = placement;
    group.add(figure);
    return figure;
  });

  return { group, figures };
}

function updateForegroundCompanions(companions, elapsed, cameraZ) {
  companions.figures.forEach((figure) => {
    const data = figure.userData;
    const bob = Math.sin(elapsed * 7.2 + data.phase) * 0.08;
    const hurry = Math.sin(elapsed * 3.4 + data.phase) * 0.12;
    figure.position.set(data.x + Math.sin(elapsed * 1.4 + data.phase) * 0.18, 0.93 + bob, cameraZ + data.z);
    figure.rotation.set(0.03 * hurry, hurry * 0.55, 0.02 * Math.sin(elapsed * 5 + data.phase));
    figure.scale.setScalar(data.scale);
  });
}

function createDust() {
  const count = 1800;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 27;
    positions[i * 3 + 1] = Math.random() * 12;
    positions[i * 3 + 2] = 36 - Math.random() * 188;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xd8f6ff,
    size: 0.075,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return { points: new THREE.Points(geometry, material), positions, phases };
}

function updateDust(dust, elapsed, cameraZ) {
  const { points, positions, phases } = dust;
  for (let i = 0; i < phases.length; i += 1) {
    const ix = i * 3;
    positions[ix] += Math.sin(elapsed * 0.65 + phases[i]) * 0.006;
    positions[ix + 1] += Math.sin(elapsed * 0.9 + phases[i]) * 0.004;
    if (positions[ix + 2] > cameraZ + 42) positions[ix + 2] -= 185;
    if (positions[ix + 2] < cameraZ - 150) positions[ix + 2] += 185;
  }
  points.geometry.attributes.position.needsUpdate = true;
  points.material.opacity = 0.28 + Math.sin(elapsed * 1.35) * 0.08;
}

function createStarField() {
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const radius = 160 + Math.random() * 120;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.42;
    positions[i * 3] = Math.cos(theta) * radius;
    positions[i * 3 + 1] = 28 + Math.sin(phi) * 82;
    positions[i * 3 + 2] = Math.sin(theta) * radius - 70;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xf5fbff,
    size: 0.22,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  return new THREE.Points(geometry, material);
}

function createCloudField() {
  const group = new THREE.Group();
  const cloudMaterial = new THREE.MeshBasicMaterial({
    color: 0x3a5b6e,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  for (let i = 0; i < 28; i += 1) {
    const cloud = new THREE.Mesh(new THREE.PlaneGeometry(22 + Math.random() * 30, 8 + Math.random() * 12), cloudMaterial.clone());
    cloud.position.set((Math.random() - 0.5) * 110, 36 + Math.random() * 28, 25 - Math.random() * 190);
    cloud.rotation.set(-0.14 + Math.random() * 0.12, 0, Math.random() * Math.PI);
    cloud.userData.speed = 0.03 + Math.random() * 0.07;
    group.add(cloud);
  }
  return group;
}

function createBirds() {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: 0x071018,
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
  });
  const shape = new THREE.Shape();
  shape.moveTo(-0.35, 0);
  shape.quadraticCurveTo(-0.1, 0.18, 0, 0);
  shape.quadraticCurveTo(0.1, 0.18, 0.35, 0);
  shape.lineTo(0, -0.05);
  shape.lineTo(-0.35, 0);
  const geometry = new THREE.ShapeGeometry(shape);
  for (let i = 0; i < 18; i += 1) {
    const bird = new THREE.Mesh(geometry, material);
    bird.position.set((Math.random() - 0.5) * 50, 18 + Math.random() * 20, -40 - Math.random() * 110);
    bird.scale.setScalar(1.2 + Math.random() * 2.8);
    bird.userData.phase = Math.random() * Math.PI * 2;
    bird.userData.speed = 0.14 + Math.random() * 0.28;
    group.add(bird);
  }
  return group;
}

function updateBirds(group, elapsed) {
  group.children.forEach((bird) => {
    bird.position.x += bird.userData.speed * 0.025;
    bird.position.y += Math.sin(elapsed * 2.4 + bird.userData.phase) * 0.008;
    bird.rotation.z = Math.sin(elapsed * 5.6 + bird.userData.phase) * 0.22;
    if (bird.position.x > 34) bird.position.x = -34;
  });
}

function createDawnPortal() {
  const group = new THREE.Group();
  const sunMaterial = new THREE.MeshBasicMaterial({
    color: 0xffc16d,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sun = new THREE.Mesh(new THREE.CircleGeometry(18, 64), sunMaterial);
  sun.position.set(0, 13, -157);
  group.add(sun);

  const rayMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe2a2,
    transparent: true,
    opacity: 0.13,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (let i = 0; i < 9; i += 1) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(8 + i * 2, 160), rayMaterial.clone());
    ray.position.set((i - 4) * 4.1, 12, -102);
    ray.rotation.set(Math.PI / 2.45, 0, (i - 4) * 0.05);
    ray.material.opacity = 0.045 + Math.random() * 0.08;
    group.add(ray);
  }
  return group;
}

function createLeader() {
  const group = new THREE.Group();
  group.position.set(0, 0.02, -128);

  const robe = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.38, 1.2, 6, 12),
    new THREE.MeshStandardMaterial({
      color: 0xe9ddbf,
      roughness: 0.78,
      emissive: 0x4a2f12,
      emissiveIntensity: 0.18,
    }),
  );
  robe.position.y = 1.2;
  robe.castShadow = true;

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 14, 10),
    new THREE.MeshStandardMaterial({ color: 0x8a6040, roughness: 0.86 }),
  );
  head.position.y = 2.0;
  head.castShadow = true;

  const staff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 3.2, 8),
    new THREE.MeshStandardMaterial({
      color: 0x6c4f2c,
      roughness: 0.55,
      emissive: 0xffb454,
      emissiveIntensity: 0.12,
    }),
  );
  staff.position.set(0.62, 1.82, -0.04);
  staff.rotation.z = -0.18;
  staff.castShadow = true;

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.82, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffd18a,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.position.set(0.52, 3.28, -0.08);
  halo.rotation.x = Math.PI / 2;

  const light = new THREE.PointLight(0xffcf89, 3.6, 34, 1.8);
  light.position.set(0.52, 3.1, -0.1);

  group.add(robe, head, staff, halo, light);
  group.scale.setScalar(1.45);
  return { group, halo, light };
}

function updateLeader(leader, elapsed) {
  leader.group.position.x = Math.sin(elapsed * 0.5) * 0.25;
  leader.group.rotation.y = Math.sin(elapsed * 0.42) * 0.08;
  leader.halo.material.opacity = 0.42 + Math.sin(elapsed * 1.6) * 0.16;
  leader.light.intensity = 2.8 + Math.sin(elapsed * 1.9) * 0.9;
}

function updateAtmosphere(elapsed, cameraZ) {
  foamStrips.children.forEach((foam) => {
    foam.position.z += Math.sin(elapsed * 2.1 + foam.userData.offset) * 0.004;
    foam.material.opacity = 0.22 + Math.sin(elapsed * 2.7 + foam.userData.offset) * 0.11;
  });

  upperSpray.children.forEach((spray) => {
    spray.position.z += spray.userData.speed * 0.015;
    spray.position.y += Math.sin(elapsed * spray.userData.speed) * 0.003;
    if (spray.position.z > cameraZ + 45) spray.position.z -= 185;
  });

  cloudField.children.forEach((cloud) => {
    cloud.position.x += cloud.userData.speed * 0.018;
    if (cloud.position.x > 68) cloud.position.x = -68;
  });

  arkGlow.children[0].material.opacity = 0.66 + Math.sin(elapsed * 0.82) * 0.13;
}
