import * as THREE from "three";
import { GLTFLoader } from "./vendor/three/examples/jsm/loaders/GLTFLoader.js";

const stage = document.getElementById("epler-companion");
const portrait = stage?.querySelector(".companion-portrait");
if (!stage || !portrait) throw new Error("EPLER companion stage is unavailable.");

const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false;
let renderer;
let animationFrame = 0;
let stopped = false;
let lastFrame = 0;
let currentState = stage.dataset.state || "idle";
let mixer;
let gestureAction;
let headBone;
let mouth;
let eyeLeft;
let eyeRight;
let headPivot;
let bodyRoot;

function makeMaterial(color, roughness = 0.72, metalness = 0.04) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addFace(headJoint) {
  const skin = makeMaterial(0xc98f6d, 0.76);
  const skinShadow = makeMaterial(0x9d634d, 0.8);
  const hair = makeMaterial(0x111d2d, 0.48);
  const eyeWhite = makeMaterial(0xf4e9dc, 0.34);
  const iris = makeMaterial(0x263d50, 0.35);
  const dark = makeMaterial(0x382a2a, 0.7);
  const lips = makeMaterial(0x874d4c, 0.55);
  headPivot = new THREE.Group();
  headPivot.position.set(0, 0.065, 0.012);
  headJoint.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.118, 24, 18), skin);
  head.scale.set(0.92, 1.16, 0.92);
  headPivot.add(head);

  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), hair);
  hairCap.scale.set(1.02, 0.52, 1.03);
  hairCap.position.set(0, 0.092, -0.004);
  headPivot.add(hairCap);

  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 12), hair);
  fringe.scale.set(1.1, 0.35, 0.62);
  fringe.position.set(-0.014, 0.065, 0.075);
  headPivot.add(fringe);

  function addEye(x) {
    const eye = new THREE.Group();
    eye.position.set(x, 0.022, 0.102);
    headPivot.add(eye);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 12), eyeWhite);
    white.scale.set(1.35, 0.62, 0.42);
    eye.add(white);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 10), iris);
    pupil.position.set(0, 0, 0.007);
    eye.add(pupil);
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.023, 14, 8), hair);
    brow.scale.set(1.2, 0.18, 0.28);
    brow.position.set(0, 0.025, -0.002);
    eye.add(brow);
    return eye;
  }
  eyeLeft = addEye(-0.044);
  eyeRight = addEye(0.044);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 14, 10), skinShadow);
  nose.scale.set(0.72, 1.25, 0.85);
  nose.position.set(0, -0.004, 0.112);
  headPivot.add(nose);

  mouth = new THREE.Mesh(new THREE.SphereGeometry(0.019, 16, 10), lips);
  mouth.scale.set(1.25, 0.22, 0.28);
  mouth.position.set(0, -0.046, 0.105);
  headPivot.add(mouth);

  const earL = new THREE.Mesh(new THREE.SphereGeometry(0.027, 14, 10), skin);
  earL.scale.set(0.48, 0.8, 0.5);
  earL.position.set(-0.112, 0.0, 0.0);
  headPivot.add(earL);
  const earR = earL.clone();
  earR.position.x = 0.112;
  headPivot.add(earR);
}

function decorateBody(gltfScene) {
  let skinned = null;
  gltfScene.traverse((object) => {
    if (object.isSkinnedMesh) {
      skinned = object;
      object.material = makeMaterial(0x17334f, 0.58, 0.12);
      object.frustumCulled = false;
    }
  });
  if (!skinned) throw new Error("The bundled avatar does not contain a skinned mesh.");

  const bones = {};
  skinned.skeleton.bones.forEach((bone) => { bones[bone.name] = bone; });
  headBone = bones.neck_joint_2 || bones.neck_joint_1;
  if (headBone) addFace(headBone);

  const handMaterial = makeMaterial(0xc98f6d, 0.76);
  for (const name of ["arm_joint_R_3", "arm_joint_L_3"]) {
    const wrist = bones[name];
    if (!wrist) continue;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), handMaterial);
    hand.scale.set(0.72, 1.18, 0.72);
    hand.position.set(0, 0.025, 0.005);
    wrist.add(hand);
  }

  const jacket = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 24, 16),
    makeMaterial(0x245477, 0.48, 0.16)
  );
  jacket.scale.set(0.31, 0.31, 0.12);
  jacket.position.set(0, 0.01, 0.045);
  (bones.torso_joint_2 || bones.torso_joint_1)?.add(jacket);

  const emblem = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0x70e5f5, emissive: 0x147c9b, emissiveIntensity: 0.65, metalness: 0.35, roughness: 0.3 })
  );
  emblem.scale.set(0.7, 0.9, 0.22);
  emblem.position.set(0, 0.01, 0.17);
  (bones.torso_joint_2 || bones.torso_joint_1)?.add(emblem);
}

function setState(state) {
  currentState = state || "idle";
  if (gestureAction) {
    gestureAction.timeScale = currentState === "thinking" ? 0.12 : currentState === "speaking" ? 0.48 : currentState === "listening" ? 0.34 : 0.22;
  }
}

async function start() {
  const scene = new THREE.Scene();
  scene.background = null;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0.02, 4.35);
  camera.lookAt(0, 0, 0);

  renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = "companion-rig-canvas";
  renderer.domElement.setAttribute("aria-hidden", "true");
  portrait.appendChild(renderer.domElement);

  const ambient = new THREE.HemisphereLight(0xc8e9ff, 0x14253a, 2.0);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffdfc5, 2.2);
  key.position.set(-2.5, 3.5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x39c9ed, 1.4);
  rim.position.set(2.5, 1.5, -2.5);
  scene.add(rim);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync("/models/epler-rigged-figure.gltf");
  bodyRoot = new THREE.Group();
  bodyRoot.scale.setScalar(1.36);
  bodyRoot.position.y = -0.99;
  scene.add(bodyRoot);
  decorateBody(gltf.scene);
  bodyRoot.add(gltf.scene);

  mixer = new THREE.AnimationMixer(gltf.scene);
  if (gltf.animations?.length) {
    gestureAction = mixer.clipAction(gltf.animations[0]);
    gestureAction.setLoop(THREE.LoopPingPong, Infinity);
    gestureAction.timeScale = reducedMotion ? 0 : 0.22;
    gestureAction.play();
  }

  const resize = () => {
    const width = Math.max(1, portrait.clientWidth);
    const height = Math.max(1, portrait.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(portrait);

  const stateObserver = new MutationObserver(() => setState(stage.dataset.state));
  stateObserver.observe(stage, { attributes: true, attributeFilter: ["data-state"] });
  setState(stage.dataset.state);

  const clock = new THREE.Clock();
  const render = (time) => {
    if (stopped || document.hidden) return;
    animationFrame = requestAnimationFrame(render);
    if (time - lastFrame < 1000 / 24) return;
    lastFrame = time;
    const delta = Math.min(clock.getDelta(), 0.06);
    if (!reducedMotion) {
      mixer?.update(delta);
      const idle = currentState === "thinking" ? 0.18 : currentState === "listening" ? 0.65 : 1;
      bodyRoot.position.y = -0.99 + Math.sin(time * 0.0014) * 0.012 * idle;
      bodyRoot.rotation.y = Math.sin(time * 0.00055) * (currentState === "listening" ? 0.09 : 0.025);
      if (headPivot) headPivot.rotation.z = currentState === "thinking" ? -0.07 : Math.sin(time * 0.001) * 0.018;
    }
    if (mouth) {
      const open = currentState === "speaking"
        ? Math.max(0.22, Math.min(2.1, (parseFloat(getComputedStyle(stage).getPropertyValue("--speech-open")) || 8) / 8))
        : 0.22;
      mouth.scale.y = currentState === "speaking" ? 0.22 + (open / 2.1) * 0.78 : 0.22;
    }
    const blink = Math.sin(time * 0.0017 + 0.4) > 0.986 ? 0.18 : 1;
    if (eyeLeft) eyeLeft.scale.y = blink;
    if (eyeRight) eyeRight.scale.y = blink;
    renderer.render(scene, camera);
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) cancelAnimationFrame(animationFrame);
    else if (!stopped) animationFrame = requestAnimationFrame(render);
  });
  renderer.domElement.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopped = true;
    cancelAnimationFrame(animationFrame);
    renderer.domElement.remove();
    portrait.classList.remove("has-rigged-avatar");
    portrait.querySelector(".companion-body")?.removeAttribute("hidden");
  }, { once: true });

  portrait.querySelector(".companion-body")?.setAttribute("hidden", "");
  portrait.classList.add("has-rigged-avatar");
  window.eplerRiggedAvatarReady = true;
  animationFrame = requestAnimationFrame(render);
}

start().catch((error) => {
  console.warn("EPLER rigged avatar unavailable; keeping the local CSS companion fallback.", error);
  portrait.querySelector(".companion-rig-canvas")?.remove();
  portrait.querySelector(".companion-body")?.removeAttribute("hidden");
  portrait.classList.remove("has-rigged-avatar");
});
