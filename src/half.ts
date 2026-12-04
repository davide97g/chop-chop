// Mezzo frutto: il modello intero tagliato da un piano di clipping (in coordinate locali, `local`; `world` va
// ricalcolato da matrixWorld a ogni movimento), l'interno in colore polpa e il disco di polpa disegnato sulla faccia.
// Lo usano il taglio in volo e la macedonia finale.
import * as THREE from "three";
import type { Fruit } from "./fruits";

const Z = new THREE.Vector3(0, 0, 1);

export type HalfModel = { obj: THREE.Group; local: THREE.Plane; world: THREE.Plane; mats: THREE.Material[] };

/** `src` è il modello del frutto (non viene toccato); `nLocal` la normale del taglio nel suo spazio; `side` ±1. */
/** `tone` scurisce polpa e disco (la macedonia ferma sotto il bloom altrimenti brucia). */
export function halfOf(src: THREE.Object3D, f: Fruit, nLocal: THREE.Vector3, side: number, discTurn = Math.random() * Math.PI * 2, tone = 1): HalfModel {
  const obj = src.clone(true) as THREE.Group;
  const local = new THREE.Plane(nLocal.clone().multiplyScalar(side), 0);
  const world = new THREE.Plane();
  const planes = [world];
  const mats: THREE.Material[] = [];
  const bodies: THREE.Mesh[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = (m.material as THREE.Material).clone();
    m.material.clippingPlanes = planes;
    mats.push(m.material);
    if (m.userData.body) bodies.push(m);
  });
  for (const b of bodies) {
    const inside = new THREE.MeshBasicMaterial({
      color: new THREE.Color(f.inside).multiplyScalar(0.9 * tone),
      side: THREE.BackSide,
      clippingPlanes: planes,
    });
    mats.push(inside);
    b.add(new THREE.Mesh(b.geometry, inside));
  }
  if (f.decal) {
    const face = nLocal.clone().multiplyScalar(-side);
    const dm = new THREE.MeshPhysicalMaterial({
      map: f.decal,
      color: new THREE.Color(0xe6e6e6).multiplyScalar(tone),
      transparent: true,
      roughness: 0.5,
      clearcoat: 0.6,
      clearcoatRoughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    mats.push(dm);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(f.minR * f.decalR, 48), dm);
    disc.quaternion.setFromUnitVectors(Z, face);
    disc.rotateZ(discTurn);
    disc.position.copy(face).multiplyScalar(0.003);
    obj.add(disc);
  }
  return { obj, local, world, mats };
}
