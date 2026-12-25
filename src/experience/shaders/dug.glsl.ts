import { FIELD, LAP } from '../harvester/Rows';

const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : `${x}`);
/** From one shoe to the next, metres: 1.03 in Blender, and a whole number of them in a lap. */
const PITCH = LAP / Math.round(LAP / 1.0323);

/**
 * What the harvester leaves in the sand (production/blender/scripts/lib/harvester_ground.py, worked out here instead of read from
 * a picture): the prints of its twelve belts, and between them the pale scar where the crust of spice was taken.
 */
export const dugPars = /* glsl */ `
uniform vec2 uDug;             // metres the harvester has come along its lap; is it there
const float LAP = ${f(LAP)}, ROW = ${f(FIELD.row)}, BEND = ${f(FIELD.turn)};
const float STRIP = 31.0;      // half the width of what it touches, metres
const float NOSE = 84.0;       // how far ahead of its middle its chains bite
const float CUT = 15.5, INNER = 17.6; // half the width of what they take; from here on it is the ground of the belts
const vec3 ACROSS = vec3(22.68, 24.0, 21.9), PASS = vec3(24.93, -0.75, -25.34); // the three pairs of tracks, from its middle
const float SHOE = ${f(PITCH)};

float sq(float x) { return x * x; }
float lot(float i) { return fract(sin(mod(i, 1571.0) * 12.9898) * 43758.5453); }
float wander(float x) {        // smooth, -1..1
  float i = floor(x), k = x - i;
  return 2.0 * mix(lot(i), lot(i + 1.0), k * k * (3.0 - 2.0 * k)) - 1.0;
}

// metres along its lap, metres across it, outwards; the way it goes there (east, south)
vec2 lapAt(vec2 xz, out vec2 way) {
  vec2 q = xz - vec2(${f(FIELD.x)}, ${f(FIELD.z)});
  if (abs(q.y) < 0.5 * ROW) {
    float side = q.x < 0.0 ? -1.0 : 1.0;
    way = vec2(0.0, -side);
    return vec2(0.5 * ROW - side * q.y + (side > 0.0 ? 0.5 * LAP : 0.0), side * q.x - BEND);
  }
  float s = sign(q.y), r;
  q.y -= s * 0.5 * ROW;
  r = max(length(q), 1e-3);
  way = vec2(q.y, -q.x) / r;
  return vec2(ROW + BEND * atan(s * q.y, -s * q.x) + (s > 0.0 ? 0.0 : 0.5 * LAP), r - BEND);
}
// metres the place lies behind its middle
float behind(float u) { return mod(uDug.x - u + 110.0, LAP) - 110.0; }

// how much was taken there by the chains, 0..1; ring: the lines its crown leaves
float taken(float u, float a, float past_, out float ring) {
  float nose = NOSE - 0.16 * sq(sq(a / 5.0)), row = mod(u, 0.5 * LAP) - nose;
  ring = a < 9.5 ? u + sqrt(93.0 - a * a) : 0.42 * u + 1.05 * (a - 9.5) + 40.0;
  return clamp(0.5 + (past_ + nose) / 1.4, 0.0, 1.0) * smoothstep(8.0, 16.0, row) * (1.0 - smoothstep(ROW - 16.0, ROW - 8.0, row));
}
float edgeOf(vec2 at, float a) { return a - CUT - 0.55 * wander(at.x / 7.0 + (at.y > 0.0 ? 71.0 : 0.0)); }

// how high it leaves the sand there, metres. fine: how much of the shoes the eye can tell, 0..1
float marks(vec2 at, float fine) {
  float past_ = behind(at.x), a = abs(at.y), h = 0.0;
  if (a < INNER) {
    float ring, much = taken(at.x, a, past_, ring), edge = edgeOf(at, a), inside = pow(clamp(0.5 - edge / 0.9, 0.0, 1.0), 1.3);
    ring += 0.5 * wander(at.y / 1.9 + 0.13 * at.x) + 0.35 * wander(at.x / 1.7 + 0.4 * at.y); // no crown turns that evenly
    h = (-0.34 + 0.014 * fine * wander(ring / 0.45) + 0.04 * wander(ring / 1.9) + 0.09 * exp(-sq((a - 9.5) / 0.7))) * inside;
    h += 0.3 * exp(-sq((edge - 0.55) / 0.62)) * (1.0 + 0.4 * wander(at.x / 2.6 + 9.0)) * (1.0 - 0.8 * inside);
    h *= much;
  } else {
    for (int k = 0; k < 3; k++) {
      float gone = clamp(0.5 + (past_ + PASS[k]) / 0.8, 0.0, 1.0);
      if (gone <= 0.0) break;                            // the first pair comes first
      float l = abs(abs(a - ACROSS[k]) - 2.25), gap = l - 1.5;
      float y = (fract(at.x / SHOE + 0.37 * float(k) + (at.y > 0.0 ? 0.42 : 0.0)) - 0.5) * SHOE;
      // between two shoes a ridge; a bar across each, bent in the middle; its two bolts
      float mark = 0.065 * smoothstep(0.43, 0.48, abs(y) / SHOE);
      mark = mix(mark, -0.17, (1.0 - smoothstep(0.08, 0.14, abs(-y - 0.2 * (l - 0.735)))) * (1.0 - smoothstep(1.44, 1.5, l)));
      mark = mix(-0.035, mark, fine);
      float under = clamp(0.5 - gap / 0.12, 0.0, 1.0) * gone;
      h = mix(h, mark - 0.12 - 0.03 * float(k), under);
      h += 0.105 * exp(-sq((gap - 0.2) / 0.2)) * (1.0 + 0.5 * wander(at.x / 0.7 + 31.0 * float(k))) * gone * (1.0 - under);
    }
  }
  return h * (1.0 - smoothstep(130.0, 420.0, past_)) * (1.0 - smoothstep(STRIP - 1.6, STRIP - 0.4, a));
}
float marksAt(vec2 xz, float fine) { vec2 way; return marks(lapAt(xz, way), fine); }

// rise per metre, east and north; share of the spice it left; how much of the sand it turned over
vec4 dugAt(vec2 xz, float footprint, out float shade_) {
  shade_ = 1.0;
  vec2 q = abs(xz - vec2(${f(FIELD.x)}, ${f(FIELD.z)}));
  if (uDug.y <= 0.0 || q.x > BEND + STRIP || q.y > 0.5 * ROW + BEND + STRIP) return vec4(0.0, 0.0, 1.0, 0.0);
  vec2 way, at = lapAt(xz, way);
  float a = abs(at.y), past_ = behind(at.x);
  if (a > STRIP || past_ > 900.0) return vec4(0.0, 0.0, 1.0, 0.0);
  float fine = 1.0 - smoothstep(0.1, 0.32, footprint), seen = 1.0 - smoothstep(0.9, 3.0, footprint), old = 1.0 - smoothstep(130.0, 420.0, past_);
  float h = marks(at, fine);
  vec2 g = vec2(0.0);
  if (seen * old > 0.0) {
    float e = max(0.03, 0.5 * footprint);
    g = vec2(marks(at + vec2(e, 0.0), fine) - h, marks(at + vec2(0.0, e), fine) - h) / e * seen;
    g = g.x * way + g.y * vec2(-way.y, way.x);
    // the sun is low: a bank as high as a hand throws a shade longer than a step
    vec2 sun = normalize(uSunDir.xz);
    float climb = uSunDir.y / length(uSunDir.xz);
    for (int i = 0; i < 3; i++) {
      float d = 0.22 * exp2(1.5 * float(i));
      shade_ = min(shade_, 0.5 + (h + climb * d - marksAt(xz + sun * d, fine)) / (0.03 + 0.05 * d));
    }
    shade_ = mix(1.0, clamp(shade_, 0.0, 1.0), seen);
  }
  float left_ = 1.0;
  if (a < INNER) {
    float ring, much = taken(at.x, a, past_, ring), inside = pow(clamp(0.5 - edgeOf(at, a) / 0.9, 0.0, 1.0), 1.3);
    float some = clamp(0.05 + 0.3 * clamp(wander(ring / 2.4) - 0.2, 0.0, 1.0), 0.03, 0.4);
    left_ = 1.0 - inside * much * (1.0 - some);
  } else
    for (int k = 0; k < 3; k++) left_ = min(left_, 1.0 - 0.3 * clamp(0.5 - (abs(abs(a - ACROSS[k]) - 2.25) - 1.5) / 0.4, 0.0, 1.0) * clamp(0.5 + (past_ + PASS[k]) / 0.8, 0.0, 1.0));
  left_ = mix(left_, 1.0, smoothstep(220.0, 900.0, past_));
  return vec4(g.x, -g.y, left_, max(1.0 - smoothstep(0.8, 0.97, left_), smoothstep(0.015, 0.05, abs(h))));
}
`;
