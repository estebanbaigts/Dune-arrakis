// from src/experience/company/Hands.ts on main, by scripts/pull_arms.mjs: do not change it here
import * as THREE from 'three';
const JOINTS = [
    [
        [
            1,
            -7,
            51
        ],
        [
            -23,
            -16,
            76
        ],
        [
            -37,
            -31,
            113
        ],
        [
            -43,
            -50,
            137
        ]
    ],
    [
        [
            31,
            -43,
            111
        ],
        [
            35,
            -60,
            135
        ],
        [
            35,
            -78,
            155
        ],
        [
            31,
            -100,
            176
        ]
    ],
    [
        [
            50,
            -57,
            91
        ],
        [
            59,
            -86,
            116
        ],
        [
            62,
            -109,
            136
        ],
        [
            62,
            -134,
            154
        ]
    ],
    [
        [
            59,
            -66,
            71
        ],
        [
            70,
            -93,
            89
        ],
        [
            75,
            -117,
            104
        ],
        [
            78,
            -144,
            118
        ]
    ],
    [
        [
            61,
            -77,
            49
        ],
        [
            68,
            -98,
            59
        ],
        [
            70,
            -115,
            66
        ],
        [
            73,
            -135,
            75
        ]
    ]
];
export const HOLDS = {
    open: {
        fingers: [
            [
                -14,
                -8,
                -6,
                5
            ],
            [
                -16,
                -10,
                -6,
                0
            ],
            [
                -14,
                -10,
                -6,
                -4
            ],
            [
                -10,
                -8,
                -6,
                -9
            ]
        ],
        thumb: [
            [
                0.72,
                0.28,
                0.63
            ],
            [
                0.68,
                0.24,
                0.7
            ],
            [
                0.55,
                0.18,
                0.8
            ]
        ]
    },
    grip: {
        fingers: [
            [
                48,
                66,
                34,
                0
            ],
            [
                52,
                68,
                36,
                0
            ],
            [
                55,
                68,
                36,
                1
            ],
            [
                58,
                66,
                34,
                3
            ]
        ],
        thumb: [
            [
                0.34,
                0.74,
                0.58
            ],
            [
                -0.3,
                0.86,
                0.42
            ],
            [
                -0.93,
                0.3,
                0.2
            ]
        ]
    },
    dig: {
        fingers: [
            [
                -8,
                2,
                2,
                7
            ],
            [
                -10,
                2,
                2,
                2
            ],
            [
                -8,
                3,
                2,
                -4
            ],
            [
                -6,
                5,
                2,
                -10
            ]
        ],
        thumb: [
            [
                0.5,
                0.44,
                0.75
            ],
            [
                0.34,
                0.4,
                0.85
            ],
            [
                0.2,
                0.42,
                0.88
            ]
        ]
    },
    claw: {
        fingers: [
            [
                34,
                40,
                20,
                0
            ],
            [
                38,
                42,
                22,
                0
            ],
            [
                40,
                42,
                22,
                1
            ],
            [
                42,
                40,
                20,
                3
            ]
        ],
        thumb: [
            [
                0.3,
                0.72,
                0.62
            ],
            [
                0,
                0.72,
                0.69
            ],
            [
                -0.28,
                0.6,
                0.75
            ]
        ]
    },
    trigger: {
        fingers: [
            [
                30,
                52,
                22,
                5
            ],
            [
                54,
                68,
                36,
                0
            ],
            [
                57,
                68,
                36,
                1
            ],
            [
                60,
                66,
                34,
                3
            ]
        ],
        thumb: [
            [
                0.4,
                0.66,
                0.64
            ],
            [
                -0.1,
                0.72,
                0.69
            ],
            [
                -0.5,
                0.42,
                0.76
            ]
        ]
    },
    cradle: {
        fingers: [
            [
                30,
                58,
                30,
                1
            ],
            [
                33,
                60,
                32,
                0
            ],
            [
                36,
                60,
                32,
                0
            ],
            [
                39,
                58,
                30,
                2
            ]
        ],
        thumb: [
            [
                0.34,
                0.7,
                0.63
            ],
            [
                0.12,
                0.66,
                0.74
            ],
            [
                -0.12,
                0.62,
                0.77
            ]
        ]
    },
    bowl: {
        fingers: [
            [
                16,
                24,
                14,
                -2
            ],
            [
                20,
                26,
                15,
                0
            ],
            [
                22,
                27,
                16,
                2
            ],
            [
                25,
                28,
                16,
                6
            ]
        ],
        thumb: [
            [
                0.52,
                0.52,
                0.68
            ],
            [
                0.2,
                0.62,
                0.76
            ],
            [
                -0.02,
                0.5,
                0.87
            ]
        ]
    }
};
const DEG = Math.PI / 180;
const SIDES = [
    'L',
    'R'
];
const name = (f, k, s)=>`finger${f + 1}${k}${s}`;
const flip = (q)=>q.set(q.x, -q.y, -q.z, q.w);
export class Anatomy {
    joints;
    s = new THREE.Vector3();
    n = new THREE.Vector3();
    f = new THREE.Vector3();
    constructor(){
        this.joints = JOINTS.map((finger)=>finger.map(([x, y, z])=>new THREE.Vector3(x, y, z).multiplyScalar(1e-3)));
        const [thumb, , middle] = this.joints;
        this.f.copy(middle[0]).normalize();
        this.s.copy(thumb[0]).addScaledVector(this.f, -thumb[0].dot(this.f)).normalize();
        this.n.crossVectors(this.f, this.s);
    }
    turns({ fingers, thumb }) {
        const { joints, s, n, f } = this;
        const all = [];
        const [way, to] = [
            new THREE.Vector3(),
            new THREE.Vector3()
        ];
        let last = new THREE.Quaternion();
        for(let k = 0; k < 3; k++){
            way.subVectors(joints[0][k + 1], joints[0][k]).normalize().applyQuaternion(last);
            const [a, b, c] = thumb[k];
            to.set(0, 0, 0).addScaledVector(s, a).addScaledVector(n, b).addScaledVector(f, c).normalize();
            const now = new THREE.Quaternion().setFromUnitVectors(way, to).multiply(last);
            all.push(last.clone().invert().multiply(now));
            last = now;
        }
        for(let i = 1; i < 5; i++){
            const axis = way.subVectors(joints[i][2], joints[i][0]).cross(n).normalize();
            const [a, b, c, aside] = fingers[i - 1];
            all.push(new THREE.Quaternion().setFromAxisAngle(n, -aside * DEG).multiply(new THREE.Quaternion().setFromAxisAngle(axis, a * DEG)));
            for (const bend of [
                b,
                c
            ])all.push(new THREE.Quaternion().setFromAxisAngle(axis, bend * DEG));
        }
        return all;
    }
}
const ANATOMY = new Anatomy();
export class Hands {
    sides;
    tips;
    known = new Map();
    constructor(bones){
        const bone = (n)=>bones.getObjectByName(n);
        this.tips = ANATOMY.joints.map((finger)=>finger[3].clone().sub(finger[2]));
        this.sides = SIDES.map((s)=>({
                fingers: [
                    0,
                    1,
                    2,
                    3,
                    4
                ].flatMap((f)=>[
                        1,
                        2,
                        3
                    ].map((k)=>bone(name(f, k, s)))),
                hand: bone(`hand${s}`)
            }));
    }
    turns(hold) {
        let turns = this.known.get(hold);
        if (!turns) this.known.set(hold, turns = ANATOMY.turns(hold));
        return turns;
    }
    get bones() {
        return this.sides.flatMap((side)=>side.fingers);
    }
    hold(side, hold, k) {
        if (k <= 0) return;
        const { fingers } = this.sides[side];
        this.turns(hold).forEach((turn, i)=>{
            q.copy(turn);
            if (side) flip(q);
            if (k < 1) fingers[i].quaternion.slerp(q, k);
            else fingers[i].quaternion.copy(q);
        });
    }
    hollow(side, target) {
        const { hand, fingers } = this.sides[side];
        hand.updateWorldMatrix(true, true);
        target.set(0, 0, 0);
        for(let f = 1; f < 4; f++)for(let k = 0; k < 3; k++){
            const bone = fingers[3 * f + k];
            target.add(v.setFromMatrixPosition(bone.matrixWorld));
            const next = v.copy(k < 2 ? fingers[3 * f + k + 1].position : this.tips[f]);
            if (k === 2 && side) next.x *= -1;
            target.add(next.applyMatrix4(bone.matrixWorld));
        }
        return target.multiplyScalar(1 / 18);
    }
    lie(side, thumb, along, target) {
        const { s, f } = ANATOMY;
        const [a, b] = [
            v.copy(s),
            w.copy(f)
        ];
        if (side) for (const p of [
            a,
            b
        ])p.x *= -1;
        frame(a, b, target).invert();
        return target.premultiply(frame(thumb, along, q));
    }
    reach(side, target) {
        this.hollow(side, target);
        return this.sides[side].hand.worldToLocal(target);
    }
}
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const [X, Y, Z, M] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Matrix4()
];
function frame(thumb, along, target) {
    Z.copy(along).normalize();
    Y.crossVectors(Z, thumb).normalize();
    X.crossVectors(Y, Z);
    return target.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
