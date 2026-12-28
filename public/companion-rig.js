import * as THREE from "three";
import { GLTFLoader } from "./vendor/three/examples/jsm/loaders/GLTFLoader.js";

const stage = document.getElementById("epler-companion");
const portrait = stage?.querySelector(".companion-portrait");
if (!stage || !portrait) throw new Error("EPLER companion stage is unavailable.");

const motionPreference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
let reducedMotion = motionPreference?.matches || false;
const updateMotionPreference = (event) => { reducedMotion = event.matches; };
if (motionPreference?.addEventListener) motionPreference.addEventListener("change", updateMotionPreference);
else motionPreference?.addListener?.(updateMotionPreference);
let renderer;
let animationFrame = 0;
let stopped = false;
let lastFrame = 0;
let currentState = stage.dataset.state || "idle";
let headPivot;
let mouth;
let mouthCavity;
let eyeLeft;
let eyeRight;
let pupilLeft;
let pupilRight;
let browLeft;
let browRight;
let bodyRoot;
let chestCore;
let chestHalo;
let shoulderLights = [];
let auraGroup;
let auraNodes = [];
let facialAccents = [];
let bones = {};
const handGroups = {};
const restRotations = new Map();
const boneAttachments = new Map();

function material(color, roughness = 0.7, metalness = 0.03) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const palette = {
  skin: material(0xc98f6d, 0.76),
  skinLight: material(0xe0ad89, 0.74),
  skinShade: material(0x995f4a, 0.8),
  hair: material(0x101b2b, 0.48),
  hairLight: material(0x233b52, 0.5),
  eyes: material(0xf7eee4, 0.32),
  iris: material(0x36728b, 0.34, 0.08),
  pupil: material(0x101a26, 0.24),
  brow: material(0x1a2736, 0.7),
  beard: material(0x26303a, 0.82),
  beardLight: material(0x394654, 0.8),
  hairAccent: material(0x49657d, 0.46, 0.12),
  skinGlow: material(0xf0c4a1, 0.48),
  faceDetail: material(0x8e5949, 0.72),
  armor: material(0x10263d, 0.34, 0.58),
  armorLight: material(0x4c89a8, 0.3, 0.62),
  jacket: material(0x173c5c, 0.52, 0.12),
  jacketEdge: material(0x2d6387, 0.48, 0.16),
  shirt: material(0xd7e5ed, 0.56),
  pants: material(0x172b43, 0.76),
  pantsLight: material(0x223b56, 0.7),
  shoe: material(0x101a28, 0.48, 0.14),
  sole: material(0x4b7188, 0.62, 0.12),
  gold: material(0x75e8f4, 0.3, 0.45),
  energy: new THREE.MeshStandardMaterial({ color: 0x8cf7ff, emissive: 0x22c8ef, emissiveIntensity: 1.25, roughness: 0.24, metalness: 0.5 }),
  trim: material(0x5f9bb8, 0.38, 0.62),
  shadowLine: material(0x754b3e, 0.86)
};

function boneSpace(parent) {
  if (!parent?.isBone) return parent;
  if (boneAttachments.has(parent)) return boneAttachments.get(parent);
  const attachment = new THREE.Group();
  parent.getWorldQuaternion(attachment.quaternion).invert();
  parent.add(attachment);
  boneAttachments.set(parent, attachment);
  return attachment;
}

function addEllipsoid(parent, size, position, mat, rotation = null) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), mat);
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  boneSpace(parent).add(mesh);
  return mesh;
}

function addCapsuleSegment(parent, child, radius, mat, depthScale = 1) {
  // Geometry is built in upright scene axes. Convert the child-parent bone offset
  // from world space into the neutralized attachment group rather than assuming
  // the source rig uses the same local axes as the custom character.
  const start = parent.getWorldPosition(new THREE.Vector3());
  const end = child.getWorldPosition(new THREE.Vector3()).sub(start);
  const length = Math.max(0.001, end.length());
  const geometry = new THREE.CapsuleGeometry(radius, Math.max(0.001, length - radius * 2), 5, 10);
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.copy(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().normalize());
  mesh.scale.z = depthScale;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  boneSpace(parent).add(mesh);
  return mesh;
}

function addTubeLine(parent, points, radius, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, points.length * 5), radius, 5, false), mat);
  mesh.castShadow = true;
  boneSpace(parent).add(mesh);
  return mesh;
}

function addHand(wrist) {
  const hand = new THREE.Group();
  hand.position.set(0, 0.018, 0.006);
  boneSpace(wrist).add(hand);
  addEllipsoid(hand, [0.044, 0.064, 0.033], [0, -0.008, 0.004], palette.skin);
  for (let i = 0; i < 4; i += 1) {
    const x = (i - 1.5) * 0.019;
    const length = 0.046 - Math.abs(i - 1.5) * 0.006;
    addEllipsoid(hand, [0.009, length, 0.010], [x, -0.066 - length * 0.32, 0.006], palette.skinLight);
  }
  addEllipsoid(hand, [0.012, 0.034, 0.012], [-0.043, -0.025, 0.012], palette.skin, [0, 0, -0.68]);
  return hand;
}

function addFace(neckJoint) {
  headPivot = new THREE.Group();
  headPivot.position.set(0, 0.075, 0.015);
  boneSpace(neckJoint).add(headPivot);

  addEllipsoid(headPivot, [0.112, 0.143, 0.103], [0, 0, 0], palette.skin);
  addEllipsoid(headPivot, [0.084, 0.064, 0.083], [0, -0.078, 0.016], palette.skinLight);
  addEllipsoid(headPivot, [0.043, 0.038, 0.025], [-0.064, -0.027, 0.058], palette.skinLight);
  addEllipsoid(headPivot, [0.043, 0.038, 0.025], [0.064, -0.027, 0.058], palette.skinLight);
  // Soft ear folds and cheek planes give the face more dimensional detail at phone scale.
  addEllipsoid(headPivot, [0.014, 0.025, 0.009], [-0.101, -0.025, 0.071], palette.skinShade, [0, 0, -0.12]);
  addEllipsoid(headPivot, [0.014, 0.025, 0.009], [0.101, -0.025, 0.071], palette.skinShade, [0, 0, 0.12]);
  addEllipsoid(headPivot, [0.045, 0.027, 0.012], [-0.059, -0.045, 0.079], palette.skinLight, [0, 0, -0.12]);
  addEllipsoid(headPivot, [0.045, 0.027, 0.012], [0.059, -0.045, 0.079], palette.skinLight, [0, 0, 0.12]);

  // A layered swept hairstyle gives the companion a recognizable, original silhouette.
  addEllipsoid(headPivot, [0.119, 0.073, 0.108], [0, 0.091, -0.012], palette.hair);
  addEllipsoid(headPivot, [0.078, 0.034, 0.067], [-0.045, 0.119, 0.046], palette.hairLight, [0, 0, -0.25]);
  addEllipsoid(headPivot, [0.073, 0.031, 0.061], [0.025, 0.126, 0.052], palette.hair, [0, 0, 0.16]);
  addEllipsoid(headPivot, [0.048, 0.047, 0.071], [-0.091, 0.043, 0.004], palette.hair);
  addEllipsoid(headPivot, [0.045, 0.042, 0.067], [0.091, 0.045, 0.004], palette.hair);

  // Sculpted jawline, neat beard and softly layered moustache.
  addEllipsoid(headPivot, [0.088, 0.054, 0.078], [0, -0.083, 0.035], palette.beard);
  addEllipsoid(headPivot, [0.043, 0.015, 0.025], [-0.023, -0.047, 0.094], palette.beardLight);
  addEllipsoid(headPivot, [0.043, 0.015, 0.025], [0.023, -0.047, 0.094], palette.beardLight);
  addEllipsoid(headPivot, [0.021, 0.033, 0.027], [0, -0.112, 0.095], palette.beard);
  addEllipsoid(headPivot, [0.013, 0.032, 0.018], [-0.091, -0.043, 0.043], palette.beard, [0, 0, -0.18]);
  addEllipsoid(headPivot, [0.013, 0.032, 0.018], [0.091, -0.043, 0.043], palette.beard, [0, 0, 0.18]);
  // A swept front lock and fine sculpted strands give the hairstyle a signature silhouette.
  addEllipsoid(headPivot, [0.047, 0.022, 0.046], [-0.028, 0.145, 0.086], palette.hairLight, [0, 0, -0.42]);
  addEllipsoid(headPivot, [0.035, 0.018, 0.038], [0.025, 0.151, 0.083], palette.hair, [0, 0, 0.28]);
  for (let i = 0; i < 4; i += 1) {
    const x = -0.055 + i * 0.036;
    const strand = addTubeLine(headPivot, [[x - 0.018, 0.142, 0.085], [x, 0.157 + (i % 2) * 0.004, 0.092], [x + 0.018, 0.148, 0.09]], 0.0018, i % 2 ? palette.hairAccent : palette.hairLight);
    facialAccents.push(strand);
  }
  // Soft cheek highlights, a defined nose bridge and subtle facial contouring.
  addEllipsoid(headPivot, [0.031, 0.018, 0.006], [-0.061, -0.035, 0.088], palette.skinGlow, [0, 0, -0.18]);
  addEllipsoid(headPivot, [0.031, 0.018, 0.006], [0.061, -0.035, 0.088], palette.skinGlow, [0, 0, 0.18]);
  addEllipsoid(headPivot, [0.009, 0.036, 0.009], [0, -0.002, 0.116], palette.skinLight);
  addEllipsoid(headPivot, [0.006, 0.004, 0.004], [-0.012, -0.031, 0.126], palette.faceDetail);
  addEllipsoid(headPivot, [0.006, 0.004, 0.004], [0.012, -0.031, 0.126], palette.faceDetail);
  // Fine beard edge lines make the jaw read as a deliberately groomed shape.
  addTubeLine(headPivot, [[-0.078, -0.075, 0.083], [-0.052, -0.119, 0.092], [0, -0.137, 0.095], [0.052, -0.119, 0.092], [0.078, -0.075, 0.083]], 0.0017, palette.beardLight);
  // Sculpted inner-ear folds and a compact luminous comms device on each side.
  for (const side of [-1, 1]) {
    addEllipsoid(headPivot, [0.009, 0.019, 0.006], [side * 0.105, -0.026, 0.076], palette.faceDetail, [0, 0, side * 0.18]);
    const earDevice = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0032, 6, 20), palette.energy);
    earDevice.position.set(side * 0.108, -0.022, 0.079);
    earDevice.rotation.y = side * 0.28;
    headPivot.add(earDevice);
    const commsCore = addEllipsoid(headPivot, [0.0045, 0.0045, 0.003], [side * 0.108, -0.022, 0.081], palette.gold);
    facialAccents.push(commsCore);
  }

  function addEye(x) {
    const eye = new THREE.Group();
    eye.position.set(x, 0.022, 0.094);
    headPivot.add(eye);
    addEllipsoid(eye, [0.025, 0.015, 0.012], [0, 0, 0], palette.eyes);
    const iris = addEllipsoid(eye, [0.009, 0.010, 0.007], [0, 0, 0.011], palette.iris);
    const pupil = addEllipsoid(eye, [0.0048, 0.0065, 0.004], [0, 0, 0.016], palette.pupil);
    addEllipsoid(eye, [0.0024, 0.0024, 0.0018], [-0.002, 0.003, 0.020], palette.eyes);
    // Two tiny catchlights make the eyes read as glossy and attentive.
    addEllipsoid(eye, [0.0032, 0.0032, 0.0018], [-0.003, 0.004, 0.0215], palette.eyes);
    addEllipsoid(eye, [0.0015, 0.0015, 0.0012], [0.004, -0.003, 0.021], palette.eyes);
    const brow = addEllipsoid(eye, [0.031, 0.008, 0.009], [0, 0.029, -0.002], palette.brow, [0, 0, x < 0 ? 0.08 : -0.08]);
    return { eye, iris, pupil, brow };
  }
  const left = addEye(-0.043);
  const right = addEye(0.043);
  eyeLeft = left.eye;
  eyeRight = right.eye;
  pupilLeft = left.pupil;
  pupilRight = right.pupil;
  browLeft = left.brow;
  browRight = right.brow;

  addEllipsoid(headPivot, [0.014, 0.029, 0.018], [0, -0.009, 0.111], palette.skinShade);
  addEllipsoid(headPivot, [0.022, 0.016, 0.022], [0, -0.027, 0.113], palette.skinLight);
  addEllipsoid(headPivot, [0.006, 0.020, 0.008], [-0.009, -0.025, 0.126], palette.skinShade, [0, 0, -0.1]);
  addEllipsoid(headPivot, [0.006, 0.020, 0.008], [0.009, -0.025, 0.126], palette.skinShade, [0, 0, 0.1]);
  mouthCavity = addEllipsoid(headPivot, [0.026, 0.009, 0.008], [0, -0.058, 0.102], palette.beard);
  mouth = addEllipsoid(headPivot, [0.026, 0.004, 0.009], [0, -0.057, 0.111], material(0x985d5c, 0.52));
  addEllipsoid(headPivot, [0.112, 0.032, 0.031], [-0.112, -0.012, 0.002], palette.skin, [0, 0, -0.08]);
  addEllipsoid(headPivot, [0.112, 0.032, 0.031], [0.112, -0.012, 0.002], palette.skin, [0, 0, 0.08]);
}

function buildOriginalCharacter(gltfScene) {
  let skinned = null;
  gltfScene.traverse((object) => {
    if (object.isSkinnedMesh) {
      skinned = object;
      object.visible = false;
      object.frustumCulled = false;
    }
  });
  if (!skinned) throw new Error("The bundled avatar skeleton is missing.");

  bones = {};
  skinned.skeleton.bones.forEach((bone) => {
    bones[bone.name] = bone;
    restRotations.set(bone.name, bone.quaternion.clone());
  });

  // Build EPLER's own clothing and silhouette on the sample's reusable 19-joint rig.
  addEllipsoid(bones.torso_joint_1, [0.175, 0.12, 0.125], [0, 0, 0.01], palette.pants);
  addCapsuleSegment(bones.torso_joint_1, bones.torso_joint_2, 0.132, palette.jacket, 0.9);
  addCapsuleSegment(bones.torso_joint_2, bones.torso_joint_3, 0.185, palette.jacket, 0.88);
  addCapsuleSegment(bones.torso_joint_3, bones.neck_joint_1, 0.073, palette.shirt, 0.86);

  // Tailored front panels, collar and the luminous EPLER chest badge.
  addEllipsoid(bones.torso_joint_2, [0.072, 0.145, 0.025], [0, 0.105, 0.145], palette.shirt);
  addEllipsoid(bones.torso_joint_2, [0.026, 0.135, 0.022], [-0.052, 0.11, 0.158], palette.jacketEdge, [0, 0, -0.2]);
  addEllipsoid(bones.torso_joint_2, [0.026, 0.135, 0.022], [0.052, 0.11, 0.158], palette.jacketEdge, [0, 0, 0.2]);
  addEllipsoid(bones.torso_joint_2, [0.057, 0.023, 0.018], [0, 0.205, 0.13], palette.shirt);
  const badge = new THREE.Group();
  badge.position.set(0, 0.12, 0.177);
  boneSpace(bones.torso_joint_2).add(badge);
  const badgeRing = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.004, 7, 28), palette.energy);
  badge.add(badgeRing);
  chestHalo = badgeRing;
  chestCore = addEllipsoid(badge, [0.009, 0.016, 0.004], [0, 0, 0.002], palette.gold);
  // Layered chest armor, precision seams and the illuminated EPLER insignia.
  addEllipsoid(bones.torso_joint_2, [0.145, 0.105, 0.018], [0, 0.035, 0.16], palette.armor, [0, 0, 0]);
  addEllipsoid(bones.torso_joint_2, [0.105, 0.012, 0.008], [0, 0.085, 0.18], palette.armorLight);
  addTubeLine(bones.torso_joint_2, [[-0.105, -0.035, 0.18], [-0.075, -0.09, 0.181], [0, -0.112, 0.183], [0.075, -0.09, 0.181], [0.105, -0.035, 0.18]], 0.0022, palette.trim);
  // A restrained holographic halo and orbiting nodes give the silhouette depth without a heavy asset.
  auraGroup = new THREE.Group();
  auraGroup.position.set(0, 0.02, -0.115);
  boneSpace(bones.torso_joint_3).add(auraGroup);
  const auraRing = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.0024, 5, 72), palette.energy);
  auraRing.rotation.x = 0.12;
  auraGroup.add(auraRing);
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2;
    const node = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), palette.gold);
    node.position.set(Math.cos(angle) * 0.285, Math.sin(angle) * 0.285, 0);
    auraGroup.add(node);
    auraNodes.push(node);
  }
  // Tailored shoulder plates, fine piping and small illuminated cuff details.
  for (const side of [-1, 1]) {
    const shoulder = addEllipsoid(bones.torso_joint_3, [0.105, 0.047, 0.105], [side * 0.145, -0.012, 0.005], palette.jacketEdge, [0, 0, side * 0.12]);
    shoulderLights.push(shoulder);
    addEllipsoid(bones.torso_joint_3, [0.073, 0.009, 0.012], [side * 0.145, 0.025, 0.091], palette.energy);
    addEllipsoid(bones.torso_joint_2, [0.006, 0.12, 0.009], [side * 0.092, 0.11, 0.174], palette.trim);
  }
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 6, 32), palette.jacketEdge);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, -0.035, 0.01);
  boneSpace(bones.torso_joint_1).add(belt);

  for (const side of ["L", "R"]) {
    const upperArm = bones[`arm_joint_${side}_1`];
    const elbow = bones[`arm_joint_${side}_2`];
    const wrist = bones[`arm_joint_${side}_3`];
    addEllipsoid(upperArm, [0.09, 0.09, 0.09], [0, 0, 0], palette.jacket);
    addCapsuleSegment(upperArm, elbow, 0.073, palette.jacket, 0.92);
    addCapsuleSegment(elbow, wrist, 0.052, palette.jacketEdge, 0.94);
    addEllipsoid(elbow, [0.057, 0.058, 0.057], [0, 0, 0], palette.jacket);
    // Fine cyan cuff bands add detail without changing the reusable skeleton.
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.004, 6, 22), palette.energy);
    cuff.position.set(0, 0, 0);
    cuff.rotation.x = Math.PI / 2;
    boneSpace(wrist).add(cuff);
    handGroups[side] = addHand(wrist);

    const thigh = bones[`leg_joint_${side}_1`];
    const knee = bones[`leg_joint_${side}_2`];
    const ankle = bones[`leg_joint_${side}_3`];
    const foot = bones[`leg_joint_${side}_5`];
    addEllipsoid(thigh, [0.105, 0.13, 0.105], [0, 0, 0], palette.pants);
    addCapsuleSegment(thigh, knee, 0.092, palette.pants, 0.92);
    addCapsuleSegment(knee, ankle, 0.064, palette.pantsLight, 0.94);
    addEllipsoid(knee, [0.068, 0.067, 0.066], [0, 0, 0], palette.pantsLight);
    addEllipsoid(foot, [0.092, 0.052, 0.14], [0, -0.012, 0.065], palette.shoe);
    addEllipsoid(foot, [0.095, 0.018, 0.145], [0, -0.054, 0.065], palette.sole);
    addEllipsoid(foot, [0.061, 0.012, 0.025], [0, 0.014, 0.16], palette.jacketEdge);
  }

  addFace(bones.neck_joint_2);
}

function setState(state) {
  currentState = state || "idle";
}

let lastGestureTime = 0;

function applyGesture(time) {
  const wave = reducedMotion ? 0 : Math.sin(time * 0.0021) * 0.62 + Math.sin(time * 0.0037 + 0.8) * 0.38;
  const accent = reducedMotion ? 0 : Math.max(0, Math.sin(time * 0.00135 + 0.7));
  const elapsed = lastGestureTime ? Math.min(100, time - lastGestureTime) : 1000 / 24;
  lastGestureTime = time;
  const blend = 1 - Math.exp(-elapsed / 95);
  const targets = new Map();

  const rightUpper = bones.arm_joint_R_1;
  const rightLower = bones.arm_joint_R_2;
  const leftUpper = bones.arm_joint_L_1;
  const leftLower = bones.arm_joint_L_2;
  if (!rightUpper || !rightLower || !leftUpper || !leftLower) return;

  // Slightly bent elbows and relaxed shoulders keep the idle pose from looking rigid.
  let rightShoulder = reducedMotion ? 0 : Math.sin(time * 0.0011) * 0.014;
  let rightElbow = -0.055;
  let leftShoulder = reducedMotion ? 0 : Math.sin(time * 0.0011 + 1.1) * 0.012;
  let leftElbow = 0.045;
  let rightWrist = 0;
  let leftWrist = 0;
  if (!reducedMotion) {
    if (currentState === "listening") {
      rightShoulder -= 0.075;
      rightElbow -= 0.09;
      rightWrist = -0.035;
    } else if (currentState === "thinking") {
      rightShoulder -= 0.48;
      rightElbow -= 0.95;
      rightWrist = -0.12;
      leftShoulder += 0.04;
    } else if (currentState === "speaking") {
      rightShoulder -= 0.18 + accent * 0.075;
      rightElbow -= 0.19 + accent * 0.105;
      rightWrist = -0.035 + wave * 0.075;
      leftShoulder += Math.sin(time * 0.0018 + 0.4) * 0.045;
      leftElbow += Math.sin(time * 0.0024 + 1.2) * 0.025;
      leftWrist = Math.sin(time * 0.0019 + 2) * 0.035;
    }
  }
  // Gentle chest motion follows a slow breathing rhythm, with a slight forward
  // attention lean while listening and a restrained upright pose while speaking.
  const breath = reducedMotion ? 0 : Math.sin(time * 0.0018) * 0.008;
  const attentionLean = reducedMotion ? 0 : currentState === "listening" ? 0.012 : currentState === "thinking" ? -0.006 : 0;
  if (bones.torso_joint_2) {
    targets.set("torso_joint_2", new THREE.Quaternion().setFromEuler(new THREE.Euler(breath + attentionLean, 0, 0)));
  }
  if (bones.torso_joint_3) {
    targets.set("torso_joint_3", new THREE.Quaternion().setFromEuler(new THREE.Euler(breath * 0.65 + attentionLean * 0.5, 0, 0)));
  }

  targets.set("arm_joint_R_1", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rightShoulder)));
  targets.set("arm_joint_R_2", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rightElbow)));
  targets.set("arm_joint_L_1", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, leftShoulder)));
  targets.set("arm_joint_L_2", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, leftElbow)));
  if (bones.arm_joint_R_3) targets.set("arm_joint_R_3", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rightWrist)));
  if (bones.arm_joint_L_3) targets.set("arm_joint_L_3", new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, leftWrist)));

  // Ease every joint back toward its rest pose when an interaction ends.
  for (const [name, bone] of Object.entries(bones)) {
    const rest = restRotations.get(name);
    if (!rest) continue;
    const target = rest.clone();
    const delta = targets.get(name);
    if (delta) target.multiply(delta);
    bone.quaternion.slerp(target, blend);
  }

  const handTargets = {
    L: new THREE.Quaternion(),
    R: new THREE.Quaternion()
  };
  if (!reducedMotion && currentState === "speaking") {
    handTargets.R.setFromEuler(new THREE.Euler(0.08 + Math.max(0, wave) * 0.08, 0, -0.1 + Math.sin(time * 0.0024) * 0.12));
    handTargets.L.setFromEuler(new THREE.Euler(0, 0, Math.sin(time * 0.002) * 0.06));
  } else if (!reducedMotion && currentState === "thinking") {
    handTargets.R.setFromEuler(new THREE.Euler(0.12, 0, -0.16));
  }
  for (const [side, hand] of Object.entries(handGroups)) hand.quaternion.slerp(handTargets[side], blend);
}

async function start() {
  const scene = new THREE.Scene();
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

  scene.add(new THREE.HemisphereLight(0xc8e9ff, 0x14253a, 2.0));
  const key = new THREE.DirectionalLight(0xffdfc5, 2.2);
  key.position.set(-2.5, 3.5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x39c9ed, 1.4);
  rim.position.set(2.5, 1.5, -2.5);
  scene.add(rim);
  const faceFill = new THREE.PointLight(0x76dfff, 0.38, 3.2);
  faceFill.position.set(0.1, 0.15, 1.6);
  scene.add(faceFill);
  const warmFill = new THREE.PointLight(0xffc99f, 0.22, 2.8);
  warmFill.position.set(-1.3, 0.1, 1.2);
  scene.add(warmFill);

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync("/models/epler-rigged-figure.gltf");
  bodyRoot = new THREE.Group();
  bodyRoot.scale.set(1.22, 1.72, 1.22);
  bodyRoot.position.y = -1.24;
  scene.add(bodyRoot);
  gltf.scene.updateMatrixWorld(true);
  buildOriginalCharacter(gltf.scene);
  bodyRoot.add(gltf.scene);

  const resize = () => {
    const width = Math.max(1, portrait.clientWidth);
    const height = Math.max(1, portrait.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(portrait);
  const stateObserver = new MutationObserver(() => setState(stage.dataset.state));
  stateObserver.observe(stage, { attributes: true, attributeFilter: ["data-state"] });
  setState(stage.dataset.state);

  const render = (time) => {
    if (stopped || document.hidden) return;
    animationFrame = requestAnimationFrame(render);
    if (time - lastFrame < 1000 / 24) return;
    lastFrame = time;
    if (!reducedMotion) {
      applyGesture(time);
      if (auraGroup) auraGroup.rotation.z = Math.sin(time * 0.00042) * 0.12;
      for (let i = 0; i < auraNodes.length; i += 1) {
        const node = auraNodes[i];
        const phase = time * 0.0007 + i * Math.PI / 2;
        node.scale.setScalar(0.72 + (Math.sin(phase) + 1) * 0.22);
      }
      const idle = currentState === "thinking" ? 0.18 : currentState === "listening" ? 0.55 : 1;
      bodyRoot.position.y = -1.24 + Math.sin(time * 0.0014) * 0.012 * idle;
      bodyRoot.rotation.y = Math.sin(time * 0.00055) * (currentState === "listening" ? 0.09 : 0.025);
      if (headPivot) {
        const headTarget = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          0,
          currentState === "listening" ? Math.sin(time * 0.0015) * 0.055 : 0,
          currentState === "thinking" ? -0.075 : Math.sin(time * 0.001) * 0.018
        ));
        headPivot.quaternion.slerp(headTarget, 0.16);
      }
    } else {
      if (auraGroup) auraGroup.rotation.z = 0;
      for (const node of auraNodes) node.scale.setScalar(0.8);
      // Restore a neutral, motion-free pose immediately when reduced motion is enabled.
      applyGesture(time);
      bodyRoot.position.y = -1.24;
      bodyRoot.rotation.set(0, 0, 0);
      if (headPivot) headPivot.quaternion.identity();
    }
    // The chest insignia breathes with the assistant's live state.
    const pulse = 0.92 + (reducedMotion ? 0 : (Math.sin(time * (currentState === "speaking" ? 0.009 : 0.003)) + 1) * 0.09);
    if (chestHalo) chestHalo.scale.setScalar(pulse);
    if (chestCore) chestCore.scale.set(1, pulse, 1);
    for (const light of shoulderLights) light.scale.y = 0.047 * pulse;
    if (mouth) {
      const amount = currentState === "speaking"
        ? Math.max(0.18, Math.min(2.2, (parseFloat(getComputedStyle(stage).getPropertyValue("--speech-open")) || 8) / 8))
        : 0.18;
      const mouthTarget = currentState === "speaking" ? 0.004 + amount * 0.004 : 0.004;
      const cavityTarget = currentState === "speaking" ? 0.006 + amount * 0.004 : 0.006;
      mouth.scale.y += (mouthTarget - mouth.scale.y) * 0.28;
      mouthCavity.scale.y += (cavityTarget - mouthCavity.scale.y) * 0.28;
    }
    // State-aware eyes and brows add readable attention without exaggerated motion.
    // A spaced, smooth blink feels more natural than a rapidly oscillating threshold.
    const blinkPhase = time % 4700;
    const blinkPulse = reducedMotion ? 0 : Math.max(0, 1 - Math.abs(blinkPhase - 2750) / 115);
    const blink = 1 - blinkPulse * 0.88;
    const eyeOpenTarget = currentState === "thinking" ? 0.88 : currentState === "speaking" ? 0.96 : 1;
    if (eyeLeft) eyeLeft.scale.y += (eyeOpenTarget * blink - eyeLeft.scale.y) * 0.42;
    if (eyeRight) eyeRight.scale.y += (eyeOpenTarget * blink - eyeRight.scale.y) * 0.42;
    if (pupilLeft && pupilRight) {
      const gazeX = currentState === "listening" && !reducedMotion ? Math.sin(time * 0.0018) * 0.003 : 0;
      const gazeY = currentState === "thinking" && !reducedMotion ? 0.003 : 0;
      for (const pupil of [pupilLeft, pupilRight]) {
        pupil.position.x += (gazeX - pupil.position.x) * 0.18;
        pupil.position.y += (gazeY - pupil.position.y) * 0.18;
      }
    }
    if (browLeft && browRight) {
      const lift = currentState === "thinking" ? 0.012 : currentState === "listening" ? 0.004 : 0;
      const leftY = 0.029 + lift + (currentState === "thinking" ? 0.003 : 0);
      const rightY = 0.029 + lift;
      const leftTilt = currentState === "thinking" ? 0.17 : currentState === "listening" ? 0.10 : 0.08;
      const rightTilt = currentState === "thinking" ? -0.04 : currentState === "listening" ? -0.10 : -0.08;
      browLeft.position.y += (leftY - browLeft.position.y) * 0.2;
      browRight.position.y += (rightY - browRight.position.y) * 0.2;
      browLeft.rotation.z += (leftTilt - browLeft.rotation.z) * 0.2;
      browRight.rotation.z += (rightTilt - browRight.rotation.z) * 0.2;
    }
    if (mouth) {
      const smileY = currentState === "idle" || currentState === "listening" ? -0.054 : -0.057;
      const smileTilt = currentState === "idle" || currentState === "listening" ? 0 : 0;
      mouth.position.y += (smileY - mouth.position.y) * 0.2;
      mouth.rotation.z += (smileTilt - mouth.rotation.z) * 0.2;
      mouthCavity.position.y += ((currentState === "idle" || currentState === "listening" ? -0.055 : -0.058) - mouthCavity.position.y) * 0.2;
    }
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
    resizeObserver.disconnect();
    stateObserver.disconnect();
    window.eplerRiggedAvatarReady = false;
    renderer.dispose();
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
  console.warn("EPLER custom character unavailable; keeping the local CSS companion fallback.", error);
  window.eplerRiggedAvatarReady = false;
  portrait.querySelector(".companion-rig-canvas")?.remove();
  portrait.querySelector(".companion-body")?.removeAttribute("hidden");
  portrait.classList.remove("has-rigged-avatar");
});
