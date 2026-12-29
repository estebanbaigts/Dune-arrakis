// from src/experience/arms/Bearing.ts on main, by scripts/pull_arms.mjs: do not change it here
import * as THREE from 'three';
import { HOLDS } from './Hands.js';
import { along, CYCLE, LOADING, palm, reach } from './Loading.js';
import { RULES } from './kinds.js';
const HELD = {
    breaker: {
        hip: [
            0.118,
            -0.172,
            0.36
        ],
        eye: [
            0,
            -0.1525,
            0.37
        ],
        left: {
            at: [
                0,
                0.027,
                0.222
            ],
            thumb: [
                0.62,
                0,
                0.78
            ],
            along: [
                -0.78,
                0.08,
                0.62
            ],
            hold: HOLDS.cradle
        }
    },
    needle: {
        hip: [
            0.118,
            -0.17,
            0.37
        ],
        eye: [
            0,
            -0.139,
            0.31
        ],
        left: {
            at: [
                0,
                0.06,
                0.215
            ],
            thumb: [
                0.58,
                0,
                0.81
            ],
            along: [
                -0.81,
                0.08,
                0.58
            ],
            hold: HOLDS.cradle
        }
    },
    rattle: {
        hip: [
            0.112,
            -0.15,
            0.4
        ],
        eye: [
            0,
            -0.131,
            0.43
        ],
        left: {
            at: [
                0,
                -0.004,
                0.137
            ],
            thumb: [
                0.15,
                0.98,
                -0.1
            ],
            along: [
                -0.28,
                0.1,
                0.95
            ],
            hold: HOLDS.grip
        }
    }
};
export const RIGHT = {
    at: [
        0,
        -0.006,
        -0.002
    ],
    thumb: [
        0,
        0.96,
        0.26
    ],
    along: [
        0.12,
        -0.26,
        0.95
    ],
    hold: HOLDS.trigger
};
const TOWARDS = 0.03;
const RUNS = {
    at: [
        -0.05,
        -0.05,
        -0.05
    ],
    up: -0.34,
    left: 0.72,
    over: 0.24
};
const RESTS = {
    at: [
        -0.05,
        -0.24,
        -0.1
    ],
    up: -0.62,
    left: 0.6,
    over: 0.1
};
const DRAWN = {
    at: [
        0.05,
        -0.34,
        -0.12
    ],
    up: -0.75,
    left: -0.25,
    over: -0.4
};
const LAGS = {
    share: 0.045,
    most: 0.09,
    soon: 9
};
const STEPS = {
    side: 0.006,
    up: 0.005
};
const { smoothstep, lerp } = THREE.MathUtils;
export class Bearing {
    matrix = new THREE.Matrix4();
    left = palm(HOLDS.cradle);
    right = palm(HOLDS.trigger);
    share = 0;
    store = new THREE.Vector3();
    gone = false;
    back = 0;
    jump = 0;
    twist = 0;
    shots = 0;
    was = 0;
    lag = new THREE.Vector2();
    azimuth = NaN;
    pitch = 0;
    at = new THREE.Vector3();
    q = new THREE.Quaternion();
    e = new THREE.Euler();
    v = new THREE.Vector3();
    m = new THREE.Matrix4();
    step(dt, c, eye, turn, stride, walks, own, calm) {
        const { at, e, left, lag, store } = this;
        const held = HELD[c.kind];
        const { kick } = RULES[c.kind];
        const more = Math.min(Math.max(c.shots - this.shots, 0), 3);
        this.shots = c.shots;
        if (more) {
            this.back = Math.min(this.back + kick.back * more, 1.8 * kick.back);
            this.jump = Math.min(this.jump + kick.jumps * more, 2 * kick.jumps);
            this.twist = kick.jumps * (Math.random() - 0.5);
        }
        const t = c.loading;
        const score = LOADING[c.kind];
        if (t !== null) {
            for (const [when, hard] of score.jolts)if (this.was < when && t >= when) {
                this.jump += 0.03 * hard;
                this.back -= 0.012 * hard;
                this.twist += 0.03 * hard * (Math.random() - 0.5);
            }
            this.was = t;
        } else this.was = 0;
        const cycles = t === null && c.kind === 'needle' && c.since < RULES.needle.rests && c.out === 1 ? c.since / RULES.needle.rests : null;
        const home = 1 - Math.exp(-dt * (c.kind === 'needle' ? 7 : 15));
        this.back -= this.back * home;
        this.jump -= this.jump * 0.8 * home;
        this.twist -= this.twist * home;
        e.setFromQuaternion(turn, 'YXZ');
        if (Number.isNaN(this.azimuth) || c.out === 0) [this.azimuth, this.pitch] = [
            e.y,
            e.x
        ];
        const turned = Math.atan2(Math.sin(e.y - this.azimuth), Math.cos(e.y - this.azimuth));
        const { clamp } = THREE.MathUtils;
        const speed = dt > 0 ? 1 / dt : 0;
        const late = own && !calm ? 1 - 0.75 * c.aim : 0;
        lag.x += (clamp(-turned * speed * LAGS.share, -LAGS.most, LAGS.most) * late - lag.x) * (1 - Math.exp(-LAGS.soon * dt));
        lag.y += (clamp(-(e.x - this.pitch) * speed * LAGS.share, -LAGS.most, LAGS.most) * late - lag.y) * (1 - Math.exp(-LAGS.soon * dt));
        [this.azimuth, this.pitch] = [
            e.y,
            e.x
        ];
        const aim = smoothstep(c.aim, 0, 1);
        const loads = t === null ? 0 : smoothstep(t, 0, 0.1) * (1 - smoothstep(t, 0.9, 1));
        const out = 1 - smoothstep(c.out, 0, 1);
        const [x, y, z] = [
            0,
            1,
            2
        ].map((i)=>lerp(held.hip[i], held.eye[i], aim));
        at.set(x, y, z);
        let [up, over] = [
            0,
            0.05 * (1 - aim)
        ];
        let aside = TOWARDS * (1 - aim);
        const low = c.low * (1 - loads) * (1 - aim);
        for (const [k, pose] of [
            [
                low,
                own ? RUNS : RESTS
            ],
            [
                out,
                DRAWN
            ]
        ]){
            if (k <= 0) continue;
            at.add(this.v.set(...pose.at).multiplyScalar(k));
            up += pose.up * k;
            aside += pose.left * k;
            over += pose.over * k;
        }
        const [line, when] = t !== null ? [
            score.tilt,
            t
        ] : [
            CYCLE.tilt,
            cycles ?? 0
        ];
        if (t !== null || cycles !== null) {
            const [x, y, z, u, l, o] = [
                1,
                2,
                3,
                4,
                5,
                6
            ].map((i)=>along(line, when, i) * (1 - aim));
            at.add(this.v.set(x, y, z));
            up += u;
            aside += l;
            over += o;
        }
        const sway = own && !calm ? walks * (1 - 0.85 * aim) * (1 + 1.4 * low) : 0;
        at.x += sway * STEPS.side * Math.sin(Math.PI * stride);
        at.y -= sway * STEPS.up * Math.abs(Math.sin(Math.PI * stride));
        at.z -= this.back;
        up += this.jump * (1 - 0.55 * aim) + lag.y;
        aside += lag.x + this.twist * (1 - 0.5 * aim);
        e.set(-up, Math.PI + aside, over, 'YXZ');
        at.set(at.x, at.y, -at.z);
        this.matrix.compose(this.v.copy(eye), turn, ONE).multiply(this.m.compose(at, this.q.setFromEuler(e), ONE));
        const { store: rounds } = score;
        reach(t === null ? [] : score.left, t ?? 0, held.left, left);
        if (cycles === null) reach(t === null ? [] : score.right, t ?? 0, RIGHT, this.right);
        else reach(CYCLE.right, cycles, RIGHT, this.right);
        this.gone = t !== null && t >= rounds.falls && t < rounds.comes;
        if (t !== null && (t < rounds.falls || t >= rounds.comes && t < rounds.home)) store.copy(left.at).sub(this.v.set(...rounds.grip));
        else store.set(0, 0, 0);
        if (t !== null && t < rounds.falls && (c.kind === 'rattle' || store.y > -0.012)) store.set(0, 0, 0);
        this.share = smoothstep(c.out, 0.1, 0.7);
        return this.matrix;
    }
}
const ONE = new THREE.Vector3(1, 1, 1);
