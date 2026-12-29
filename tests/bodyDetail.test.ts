import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GRAPHICS_LEVEL_IDS, GRAPHICS_PRESETS } from '../src/config';
import { pictureOf } from '../src/core/graphics';
import { makeKit } from '../src/character/kits';
import { buildRig, type BodyLook } from '../src/character/rig';
import { shows, simpler, Surfaces } from '../src/world/detail';
import { inBlocks } from '../src/world/stands';
import { Post } from '../src/fx/post';

// A lower graphics level draws the same players and the same hall with less in them. The body a player reads
// (how tall, how far the arms reach, which team) must not change with it.

const kit = makeKit(0, false, 3);
const tris = (g: THREE.BufferGeometry) => g.index!.count / 3;
const sizeOf = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

describe('a body at each graphics level', () => {
  it('is the same size at every level, with fewer triangles at Low and fewer still at Very low', () => {
    const at = GRAPHICS_LEVEL_IDS.map((l) => buildRig(1.95, kit, pictureOf(GRAPHICS_PRESETS[l])).mesh.geometry);
    const full = sizeOf(at[at.length - 1]);
    for (const g of at) {
      const b = sizeOf(g);
      // (a rounder shape cut with fewer corners is a little slimmer)
      expect(b.min.distanceTo(full.min)).toBeLessThan(0.04);
      expect(b.max.distanceTo(full.max)).toBeLessThan(0.04);
      expect([...(g.attributes.position.array as Float32Array)].every(Number.isFinite)).toBe(true);
    }
    const [veryLow, low, medium, high] = at.map(tris);
    expect(low).toBeLessThan(high * 0.45);
    expect(veryLow).toBeLessThan(low * 0.85);
    expect(medium).toBe(high);
  });

  it('skin stays under the socks and the knee pads, standing and with the knee bent, at every level', () => {
    const own = { ...kit, skin: 0xff0000, socks: 0x00ff00, pads: 0x0000ff };
    for (const l of ['veryLow', 'low', 'high'] as const)
      for (const bend of [0, 0.6, 1.2]) {
        const { mesh, bones } = buildRig(1.95, own, pictureOf(GRAPHICS_PRESETS[l]));
        bones.thighR.rotation.x = bend / 2;
        bones.shinR.rotation.x = -bend;
        bones.hips.updateMatrixWorld(true);
        const joints = [bones.thighR, bones.shinR, bones.footR];
        const [hip, knee, ankle] = joints.map((b) => b.getWorldPosition(new THREE.Vector3()));
        // the right leg as it is drawn in this pose
        const { position, color, skinIndex } = mesh.geometry.attributes;
        const at = Array.from({ length: position.count }, (_, i) =>
          mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(position, i)),
        );
        const legs = new Set(joints.map((b) => mesh.skeleton.bones.indexOf(b)));
        const all = [...mesh.geometry.index!.array];
        const faces = all.flatMap((v, k) => (k % 3 === 0 && legs.has(skinIndex.getX(v)) ? [all.slice(k, k + 3)] : []));
        /** from how many of 36 sides skin is the first thing seen, looking at the middle of the leg; `behind`: from the back too */
        const skinAt = (from: THREE.Vector3, to: THREE.Vector3, along: number, behind: boolean) => {
          const c = from.clone().lerp(to, along);
          const side = new THREE.Vector3(1, 0, 0);
          const front = new THREE.Vector3().crossVectors(side, to.clone().sub(from)).normalize();
          const sides = Array.from({ length: 36 }, (_, i) => (i * Math.PI) / 18).filter((a) => behind || Math.sin(a) > -0.7);
          return sides.filter((a) => {
            const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(front, Math.sin(a));
            const ray = new THREE.Ray(c.clone().addScaledVector(d, 0.1), d.clone().negate());
            let near = Infinity;
            let first = -1;
            for (const [i, j, k] of faces) {
              const hit = ray.intersectTriangle(at[i], at[j], at[k], true, new THREE.Vector3());
              const far = hit ? hit.distanceTo(ray.origin) : Infinity;
              if (far < near) [near, first] = [far, i];
            }
            return color.getX(first) > 0.9 && color.getY(first) < 0.1;
          }).length;
        };
        const where = `${l}, bent ${bend}`;
        for (let t = 0.62; t <= 0.96; t += 0.04)
          expect(skinAt(knee, ankle, t, true), `${where}: the sock, ${t.toFixed(2)} down the shin`).toBe(0);
        // (behind a bent knee the calf is in front of the pad)
        for (let t = 0.86; t <= 1; t += 0.02)
          expect(skinAt(hip, knee, t, !bend), `${where}: the pad, ${t.toFixed(2)} down the thigh`).toBe(0);
        for (let t = 0; t <= 0.14; t += 0.02)
          expect(skinAt(knee, ankle, t, !bend), `${where}: the pad, ${t.toFixed(2)} down the shin`).toBe(0);
        // (and the bare calf between them is skin: the check sees what it should)
        expect(skinAt(knee, ankle, 0.4, true)).toBe(36);
      }
  });

  it('changes level where it stands, and back to the very same body', () => {
    const rig = buildRig(1.95, kit);
    const before = [...(rig.mesh.geometry.attributes.position.array as Float32Array)];
    rig.bones.upperArmR.rotation.x = 2;
    rig.root.position.set(3, 0, -4);
    rig.root.updateMatrixWorld(true);
    expect(rig.setDetail(pictureOf(GRAPHICS_PRESETS.veryLow))).toBe(true);
    // the same change again does nothing
    expect(rig.setDetail(pictureOf(GRAPHICS_PRESETS.veryLow))).toBe(false);
    // sculpted while it was in the middle of a swing elsewhere on the court: from where its bones rest all the same
    const fresh = buildRig(1.95, kit, pictureOf(GRAPHICS_PRESETS.veryLow));
    expect(rig.mesh.geometry.attributes.position.array).toEqual(fresh.mesh.geometry.attributes.position.array);
    rig.setDetail(pictureOf(GRAPHICS_PRESETS.high));
    expect([...(rig.mesh.geometry.attributes.position.array as Float32Array)]).toEqual(before);
  });

  it('keeps its fade: a body the camera is inside, or a ghost, is still one after the level changes', () => {
    const rig = buildRig(1.95, kit);
    rig.setOpacity(0.4);
    rig.material.nearFade.set(0.05, 0.07);
    for (const look of [
      pictureOf(GRAPHICS_PRESETS.veryLow),
      pictureOf(GRAPHICS_PRESETS.medium),
      pictureOf(GRAPHICS_PRESETS.high),
    ] as BodyLook[]) {
      rig.setDetail(look);
      expect(rig.mesh.material).toBe(rig.material);
      expect(rig.material.opacity).toBeCloseTo(0.4);
      expect(rig.material.transparent).toBe(true);
      expect(rig.material.nearFade.toArray()).toEqual([0.05, 0.07]);
      // the ghost's depth pass draws the same body
      const bodies = rig.root.children.flatMap((c) => ((c as THREE.SkinnedMesh).isSkinnedMesh ? [c as THREE.SkinnedMesh] : []));
      expect(new Set(bodies.map((m) => m.geometry)).size).toBe(1);
    }
  });
});

describe('what a pass of the picture does not show is not worked out for it', () => {
  type Pass = (mesh: THREE.SkinnedMesh, when: 'before' | 'after') => void;
  const mirror = new THREE.PerspectiveCamera();
  mirror.userData.coarseBodies = true;
  const eye = new THREE.PerspectiveCamera();
  // (what three passes them is not looked at, but for the camera)
  const call = (f: unknown, mesh: THREE.SkinnedMesh, camera: THREE.Camera) =>
    (f as (...a: unknown[]) => void).call(mesh, null, null, camera, null, mesh.geometry, null);
  const main: Pass = (m, when) => call(when === 'before' ? m.onBeforeRender : m.onAfterRender, m, eye);
  const inFloor: Pass = (m, when) => call(when === 'before' ? m.onBeforeRender : m.onAfterRender, m, mirror);
  const shadow: Pass = (m, when) => call(when === 'before' ? m.onBeforeShadow : m.onAfterShadow, m, eye);

  /** the box round the corners the triangles use, and how many triangles there are */
  const drawn = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position as THREE.BufferAttribute;
    const box = new THREE.Box3();
    for (const i of g.index!.array) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
    return { box, tris: tris(g) };
  };

  it('a shadow and the image in the floor take a coarser body of the same size, and it is whole again after each', () => {
    const { mesh } = buildRig(1.95, kit);
    const whole = mesh.geometry.index;
    const full = drawn(mesh.geometry);
    for (const pass of [shadow, inFloor]) {
      pass(mesh, 'before');
      const coarse = drawn(mesh.geometry);
      expect(coarse.tris).toBeLessThan(full.tris * 0.45);
      expect(coarse.box.min.distanceTo(full.box.min)).toBeLessThan(0.04);
      expect(coarse.box.max.distanceTo(full.box.max)).toBeLessThan(0.04);
      pass(mesh, 'after');
      expect(mesh.geometry.index).toBe(whole);
    }
    main(mesh, 'before');
    expect(mesh.geometry.index).toBe(whole);
  });

  it('a body already as coarse as its shadow has no second one', () => {
    const { mesh } = buildRig(1.95, kit, pictureOf(GRAPHICS_PRESETS.veryLow));
    const whole = mesh.geometry.index;
    shadow(mesh, 'before');
    expect(mesh.geometry.index).toBe(whole);
  });

  it('the bones go to the GPU once for each pose, not once for each pass', () => {
    const { mesh, root, bones } = buildRig(1.95, kit);
    mesh.skeleton.computeBoneTexture();
    const sent = () => mesh.skeleton.boneTexture!.version;
    root.updateMatrixWorld();
    const before = sent();
    for (let pass = 0; pass < 3; pass++) mesh.skeleton.update();
    expect(sent()).toBe(before + 1);
    bones.upperArmR.rotation.x = 1;
    root.updateMatrixWorld();
    const was = [...mesh.skeleton.boneMatrices!];
    mesh.skeleton.update();
    expect(sent()).toBe(before + 2);
    expect([...mesh.skeleton.boneMatrices!]).not.toEqual(was);
  });

  it('where everything stands is worked out once for a picture, before its first pass', () => {
    const scene = new THREE.Scene();
    const ball = new THREE.Object3D();
    scene.add(ball);
    let times = 0;
    const own = ball.updateMatrixWorld.bind(ball);
    ball.updateMatrixWorld = (force) => {
      times++;
      own(force);
    };
    const seen: number[] = [];
    const pass = (s: THREE.Object3D) => {
      if (s !== scene) return;
      if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
      seen.push(ball.matrixWorld.elements[12]);
    };
    const renderer = { autoClear: true, setRenderTarget: () => {}, render: pass } as unknown as THREE.WebGLRenderer;
    const post = new Post(renderer, scene, eye);
    post.glow = false;
    post.preRender = () => pass(scene);
    ball.position.x = 3;
    post.render();
    expect([seen, times]).toEqual([[3, 3], 1]);
    // (whoever draws the scene next, without this, gets it worked out as ever)
    expect(scene.matrixWorldAutoUpdate).toBe(true);
  });

  it('the chairs come in blocks along each side of the stands, every chair in one of them', () => {
    const chairs = [0, Math.PI, Math.PI / 2, -Math.PI / 2].flatMap((rot) =>
      Array.from({ length: 60 }, (_, i) => {
        const along = (i - 30) * 0.55;
        const side = Math.abs(Math.sin(rot)) > 0.5;
        return { rot, x: side ? 12 * Math.sign(rot) : along, z: side ? along : rot ? -15 : 15 };
      }),
    );
    const blocks = inBlocks(chairs, 8);
    expect(blocks.flat()).toHaveLength(chairs.length);
    expect(new Set(blocks.flat())).toEqual(new Set(chairs));
    expect(blocks.length).toBeGreaterThan(12);
    for (const b of blocks) {
      const size = new THREE.Box3().setFromPoints(b.map((c) => new THREE.Vector3(c.x, 0, c.z))).getSize(new THREE.Vector3());
      expect(size.length()).toBeLessThanOrEqual(8);
    }
  });

  it('the level floor is lit as this version of three lights it', () => {
    // `src/world/levelFloor.ts` writes three's own sums out in fewer steps. On another version of three, compare them with
    // three's (`lights_physical_pars_fragment`, `lights_fragment_*`), look at a floor beside three's own, then move this on.
    expect(THREE.REVISION).toBe('187');
  });
});

describe('the venue at each graphics level', () => {
  it('there is a crowd at every level, drawn one way or the other', () => {
    for (const l of GRAPHICS_LEVEL_IDS)
      expect(Number(shows('fans', pictureOf(GRAPHICS_PRESETS[l]))) + Number(shows('paintedCrowd', pictureOf(GRAPHICS_PRESETS[l])))).toBe(1);
  });

  it('empty rows keep their chairs for as long as single fans sit on them', () => {
    expect(shows('seats', pictureOf(GRAPHICS_PRESETS.low))).toBe(false);
    expect(shows('openSeats', pictureOf(GRAPHICS_PRESETS.low))).toBe(true);
    expect(shows('openSeats', pictureOf(GRAPHICS_PRESETS.veryLow))).toBe(false);
  });

  it('a simpler surface keeps the colour, the picture on it and its place over what it lies on', () => {
    const m = new THREE.MeshStandardMaterial({
      color: 0x3366cc,
      map: new THREE.Texture(),
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
      alphaTest: 0.35,
    });
    for (const s of ['plain', 'flat'] as const) {
      const l = simpler(m, s);
      expect(l.color.getHex()).toBe(0x3366cc);
      expect(l.map).toBe(m.map);
      expect([l.polygonOffset, l.polygonOffsetFactor, l.polygonOffsetUnits]).toEqual([true, -3, -3]);
      expect([l.side, l.alphaTest]).toEqual([THREE.DoubleSide, 0.35]);
    }
  });

  it('goes back to its own surface, and leaves one with a shader of its own (the net) alone', () => {
    const group = new THREE.Group();
    const wall = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const net = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    net.material.onBeforeCompile = () => {};
    group.add(wall, net);
    const own = wall.material;
    const netOwn = net.material;
    const s = new Surfaces();
    s.add(group);
    s.set('flat');
    expect(wall.material).not.toBe(own);
    expect(net.material).toBe(netOwn);
    s.set('full');
    expect(wall.material).toBe(own);
  });
});
