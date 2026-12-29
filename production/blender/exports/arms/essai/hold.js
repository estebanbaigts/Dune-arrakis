/** A nomad of exports/nomads holds an arm: as src/experience/company/Fremen.ts does in the game (`brace`, `bear`), for the test page only. */
import { MathUtils, Quaternion, Vector3 } from 'three';
import { Hands } from './jeu/Hands.js';

const LONGER = 1.3, AHEAD = new Vector3(0, 0, 1);
const V = Array.from({ length: 12 }, () => new Vector3()), Q = Array.from({ length: 8 }, () => new Quaternion());
const at = (o, target) => target.setFromMatrixPosition(o.matrixWorld);

export class Holder {
  /** `own`: seen through their own eyes: no head, no cloak. */
  constructor(someone) {
    const f = someone.figure, bone = (n) => f.getObjectByName(n) ?? f.getObjectByName(n.replace('.', ''));
    this.someone = someone;
    this.named = Object.fromEntries(['neck', 'head', 'chest', 'held'].map((n) => [n, bone(n)]));
    this.arms = ['L', 'R'].map((s) => ({ upper: bone(`upperarm.${s}`), fore: bone(`forearm.${s}`), hand: bone(`hand.${s}`) }));
    this.hands = new Hands(f);
    this.rest = this.arms.map(({ fore, hand }) => [fore.position.clone(), hand.position.clone()]);
  }

  /** Before the nomad moves: the mixer only writes what has changed, and would leave them turned as the arm left them. */
  undo() {
    for (const [bone, q] of this.were ?? []) bone.quaternion.copy(q);
  }

  /** eye: where theirs is, turn: which way they look, radians; bearing: Bearing.ts. How far each hand is from where it should be, metres. */
  step(eye, turn, pitch, bearing, own) {
    const { someone, named: { neck, head, chest, held }, arms, hands } = this;
    this.were = [chest, neck, ...arms.flatMap(({ upper, fore, hand }) => [upper, fore, hand])].map((b) => [b, b.quaternion.clone()]);
    for (const part of someone.parts) part[2].visible &&= !own;
    neck.scale.setScalar(own ? 1e-4 : 1);
    chest.rotateY(-0.5);
    chest.rotateX(0.09 - 0.25 * pitch);
    neck.rotateY(0.5);
    // the joint of their head is a little under and behind their eyes
    someone.root.rotation.set(0, turn, 0);
    someone.root.updateMatrixWorld(true);
    const j = at(head, V[8]);
    V[9].set(eye.x - Math.sin(turn) * 0.09, eye.y - 0.075, eye.z - Math.cos(turn) * 0.09).sub(j);
    if (own) V[9].addScaledVector(V[10].set(-Math.sin(turn), 0, -Math.cos(turn)), 0.03 + 0.12 * Math.max(-pitch, 0));
    someone.root.position.add(V[9]);
    someone.root.updateMatrixWorld(true);
    if (held) {                                              // their staff goes on their back
      const turned = chest.getWorldQuaternion(Q[0]), up = held.parent.getWorldQuaternion(Q[6]).invert();
      const p = V[0].set(0.02, -0.02, -0.2).applyQuaternion(turned).add(at(chest, V[1]));
      held.position.copy(held.parent.worldToLocal(p));
      held.quaternion.copy(up.multiply(turned.multiply(Q[1].setFromAxisAngle(AHEAD, 0.5))));
    }
    const world = Q[3].setFromRotationMatrix(bearing.matrix), share = bearing.share;
    return [bearing.left, bearing.right].map(({ at: to, thumb, along, hold, was, closed }, side) => {
      const { upper, fore, hand } = arms[side];
      fore.position.copy(this.rest[side][0]), hand.position.copy(this.rest[side][1]);
      if (closed < 1) hands.hold(side, was, share);
      hands.hold(side, hold, share * closed);
      const goal = V[7].copy(to).applyMatrix4(bearing.matrix);
      const turned = hands.lie(side, V[5].copy(thumb).applyQuaternion(world), V[6].copy(along).applyQuaternion(world), Q[4]);
      goal.sub(hands.reach(side, V[5]).applyQuaternion(turned));
      upper.updateWorldMatrix(true, true);
      at(upper, V[6]);
      const long = V[6].distanceTo(at(fore, V[0])) + V[0].distanceTo(at(hand, V[1])), size = MathUtils.clamp(V[6].distanceTo(goal) / (0.97 * long), 1, LONGER);
      if (size > 1) { for (const b of [fore, hand]) b.position.multiplyScalar(size); upper.updateMatrixWorld(true); }
      const before = hand.getWorldQuaternion(Q[5]);
      reach(upper, fore, hand, goal.lerp(at(hand, V[8]), 1 - share));
      hand.quaternion.copy(fore.getWorldQuaternion(Q[1]).invert().multiply(turned.slerp(before, 1 - share)));
      hand.updateMatrixWorld(true);
      return at(hand, V[9]).distanceTo(goal);
    });
  }
}

/** A shoulder and an elbow, so that the wrist is there. */
function reach(upper, fore, hand, goal) {
  const [hip, knee, ankle, a, b] = V;
  const turn = (bone, by) => {
    const parent = bone.parent.getWorldQuaternion(Q[1]);
    bone.quaternion.premultiply(Q[2].copy(parent).invert().multiply(by).multiply(parent));
    bone.updateMatrixWorld(true);
  };
  at(upper, hip), at(fore, knee), at(hand, ankle);
  const up = hip.distanceTo(knee), down = knee.distanceTo(ankle), far = MathUtils.clamp(hip.distanceTo(goal), Math.abs(up - down) + 0.02, 0.995 * (up + down));
  a.subVectors(hip, knee), b.subVectors(ankle, knee);
  const bent = Math.acos(MathUtils.clamp((up * up + down * down - far * far) / (2 * up * down), -1, 1)), axis = V[11].crossVectors(a, b);
  if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
  turn(fore, Q[0].setFromAxisAngle(axis.normalize(), bent - a.angleTo(b)));
  at(hand, ankle);
  turn(upper, Q[0].setFromUnitVectors(a.subVectors(ankle, hip).normalize(), b.subVectors(goal, hip).normalize()));
}

