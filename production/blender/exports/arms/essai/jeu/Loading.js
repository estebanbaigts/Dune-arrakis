// from src/experience/arms/Loading.ts on main, by scripts/pull_arms.mjs: do not change it here
import * as THREE from 'three';
import { HOLDS } from './Hands.js';
const TAKES = {
    thumb: [
        0.35,
        0.55,
        0.75
    ],
    along: [
        -0.75,
        0.55,
        0.3
    ],
    hold: HOLDS.cradle
};
const PULLS = {
    thumb: [
        0.1,
        0.97,
        -0.2
    ],
    along: [
        -0.42,
        0.24,
        0.87
    ],
    hold: HOLDS.grip
};
const FLAT = {
    thumb: [
        -0.3,
        -0.22,
        -0.93
    ],
    along: [
        -0.62,
        0.78,
        0.02
    ],
    hold: HOLDS.cradle
};
const LEVER = {
    thumb: [
        0.35,
        0.72,
        0.6
    ],
    along: [
        0.55,
        -0.3,
        0.78
    ],
    hold: HOLDS.grip
};
const plus = ([a, b, c], x, y, z)=>[
        a + x,
        b + y,
        c + z
    ];
const DRUM = [
    0.024,
    -0.008,
    0.108
];
const HANDLE = [
    0.047,
    0.084,
    0.05
];
const BOX = [
    0.006,
    0.008,
    0.052
];
const BALL = [
    -0.061,
    0.05,
    -0.115
];
const RIM = [
    0.004,
    0.13,
    0.026
];
export const LOADING = {
    breaker: {
        left: [
            [
                0,
                null
            ],
            [
                0.1,
                DRUM,
                TAKES
            ],
            [
                0.17,
                DRUM,
                TAKES
            ],
            [
                0.24,
                plus(DRUM, 0.03, -0.09, -0.01),
                TAKES
            ],
            [
                0.29,
                plus(DRUM, 0.09, -0.19, -0.04),
                TAKES
            ],
            [
                0.4,
                [
                    0.08,
                    -0.33,
                    -0.12
                ],
                TAKES
            ],
            [
                0.53,
                plus(DRUM, 0.012, -0.085, 0.006),
                TAKES
            ],
            [
                0.585,
                DRUM,
                TAKES
            ],
            [
                0.63,
                DRUM,
                TAKES
            ],
            [
                0.71,
                HANDLE,
                PULLS
            ],
            [
                0.735,
                HANDLE,
                PULLS
            ],
            [
                0.79,
                plus(HANDLE, 0, 0, -0.036),
                PULLS
            ],
            [
                0.82,
                plus(HANDLE, 0.004, 0, -0.036),
                PULLS
            ],
            [
                0.86,
                plus(HANDLE, 0.035, 0.02, -0.03),
                PULLS
            ],
            [
                0.98,
                null
            ]
        ],
        right: [],
        store: {
            heart: [
                0,
                0.018,
                0.108
            ],
            falls: 0.27,
            thrown: [
                1.3,
                -0.9,
                0.3
            ],
            comes: 0.4,
            home: 0.585,
            grip: DRUM
        },
        bolt: [
            [
                0.735,
                0
            ],
            [
                0.79,
                1
            ],
            [
                0.825,
                1
            ],
            [
                0.838,
                0
            ]
        ],
        lid: [],
        spin: [],
        tilt: [
            [
                0,
                0,
                0,
                0,
                0,
                0,
                0
            ],
            [
                0.13,
                -0.05,
                0.13,
                0.05,
                0.2,
                0.42,
                0.34
            ],
            [
                0.3,
                -0.045,
                0.15,
                0.05,
                0.26,
                0.46,
                0.42
            ],
            [
                0.6,
                -0.055,
                0.135,
                0.05,
                0.2,
                0.42,
                0.34
            ],
            [
                0.73,
                -0.07,
                0.03,
                -0.01,
                0.13,
                0.3,
                0.12
            ],
            [
                0.85,
                -0.07,
                0.03,
                -0.01,
                0.13,
                0.3,
                0.12
            ],
            [
                1,
                0,
                0,
                0,
                0,
                0,
                0
            ]
        ],
        jolts: [
            [
                0.17,
                0.35
            ],
            [
                0.585,
                1.1
            ],
            [
                0.838,
                0.8
            ]
        ],
        heard: [
            [
                0.02,
                'cloth'
            ],
            [
                0.16,
                'free'
            ],
            [
                0.24,
                'slide'
            ],
            [
                0.585,
                'home'
            ],
            [
                0.735,
                'back'
            ],
            [
                0.83,
                'snap'
            ],
            [
                0.86,
                'wakes'
            ]
        ]
    },
    needle: {
        left: [
            [
                0,
                null
            ],
            [
                0.2,
                BOX,
                TAKES
            ],
            [
                0.25,
                BOX,
                TAKES
            ],
            [
                0.33,
                plus(BOX, 0.03, -0.12, -0.02),
                TAKES
            ],
            [
                0.37,
                plus(BOX, 0.07, -0.19, -0.05),
                TAKES
            ],
            [
                0.47,
                [
                    0.07,
                    -0.34,
                    -0.14
                ],
                TAKES
            ],
            [
                0.58,
                plus(BOX, 0.004, -0.09, 0.004),
                TAKES
            ],
            [
                0.635,
                BOX,
                TAKES
            ],
            [
                0.69,
                BOX,
                TAKES
            ],
            [
                0.84,
                null
            ]
        ],
        right: [
            [
                0,
                null
            ],
            [
                0.07,
                BALL,
                LEVER
            ],
            [
                0.12,
                [
                    -0.074,
                    0.104,
                    -0.115
                ],
                LEVER
            ],
            [
                0.17,
                [
                    -0.074,
                    0.104,
                    -0.161
                ],
                LEVER
            ],
            [
                0.24,
                null
            ],
            [
                0.7,
                null
            ],
            [
                0.77,
                [
                    -0.074,
                    0.104,
                    -0.161
                ],
                LEVER
            ],
            [
                0.82,
                [
                    -0.074,
                    0.104,
                    -0.115
                ],
                LEVER
            ],
            [
                0.87,
                BALL,
                LEVER
            ],
            [
                0.95,
                null
            ]
        ],
        store: {
            heart: [
                0,
                0.03,
                0.05
            ],
            falls: 0.345,
            thrown: [
                1,
                -1,
                0.1
            ],
            comes: 0.47,
            home: 0.635,
            grip: BOX
        },
        bolt: [
            [
                0.07,
                0
            ],
            [
                0.12,
                1
            ],
            [
                0.17,
                2
            ],
            [
                0.77,
                2
            ],
            [
                0.82,
                1
            ],
            [
                0.87,
                0
            ]
        ],
        lid: [],
        spin: [],
        tilt: [
            [
                0,
                0,
                0,
                0,
                0,
                0,
                0
            ],
            [
                0.09,
                -0.06,
                0.02,
                0,
                0.1,
                0.18,
                0.3
            ],
            [
                0.18,
                -0.06,
                0.02,
                -0.02,
                0.12,
                0.18,
                0.34
            ],
            [
                0.28,
                -0.07,
                0.11,
                0.05,
                0.2,
                0.42,
                0.36
            ],
            [
                0.66,
                -0.07,
                0.11,
                0.05,
                0.18,
                0.42,
                0.34
            ],
            [
                0.78,
                -0.06,
                0.02,
                -0.01,
                0.1,
                0.2,
                0.3
            ],
            [
                0.88,
                -0.05,
                0.01,
                0,
                0.06,
                0.12,
                0.2
            ],
            [
                1,
                0,
                0,
                0,
                0,
                0,
                0
            ]
        ],
        jolts: [
            [
                0.17,
                0.3
            ],
            [
                0.25,
                0.25
            ],
            [
                0.635,
                0.7
            ],
            [
                0.82,
                0.3
            ],
            [
                0.87,
                0.3
            ]
        ],
        heard: [
            [
                0.02,
                'cloth'
            ],
            [
                0.1,
                'back'
            ],
            [
                0.24,
                'free'
            ],
            [
                0.3,
                'slide'
            ],
            [
                0.635,
                'home'
            ],
            [
                0.82,
                'snap'
            ],
            [
                0.88,
                'wakes'
            ]
        ]
    },
    rattle: {
        left: [
            [
                0,
                null
            ],
            [
                0.12,
                [
                    0.07,
                    -0.03,
                    0.1
                ],
                PULLS
            ],
            [
                0.24,
                [
                    0.12,
                    -0.2,
                    -0.02
                ],
                TAKES
            ],
            [
                0.36,
                [
                    0.16,
                    0.03,
                    0.02
                ],
                FLAT
            ],
            [
                0.46,
                plus(RIM, 0.05, 0.065, 0.01),
                FLAT
            ],
            [
                0.545,
                RIM,
                FLAT
            ],
            [
                0.58,
                RIM,
                FLAT
            ],
            [
                0.63,
                plus(RIM, 0.03, 0.06, 0.015),
                FLAT
            ],
            [
                0.675,
                plus(RIM, 0, 0.012, 0.004),
                FLAT
            ],
            [
                0.71,
                plus(RIM, 0, 0.012, 0.004),
                FLAT
            ],
            [
                0.77,
                plus(RIM, 0.012, -0.002, 0.07),
                FLAT
            ],
            [
                0.95,
                null
            ]
        ],
        right: [],
        store: {
            heart: [
                0,
                0.082,
                0.024
            ],
            falls: 0.12,
            thrown: [
                0.9,
                2.5,
                -0.5
            ],
            comes: 0.36,
            home: 0.545,
            grip: RIM
        },
        bolt: [
            [
                0.05,
                0
            ],
            [
                0.1,
                1
            ],
            [
                0.66,
                1
            ],
            [
                0.7,
                0
            ]
        ],
        lid: [
            [
                0.06,
                0
            ],
            [
                0.12,
                1.08
            ],
            [
                0.17,
                1
            ],
            [
                0.6,
                1
            ],
            [
                0.675,
                0
            ]
        ],
        spin: [
            [
                0.7,
                0
            ],
            [
                0.8,
                9
            ],
            [
                0.9,
                14
            ],
            [
                1,
                16
            ]
        ],
        tilt: [
            [
                0,
                0,
                0,
                0,
                0,
                0,
                0
            ],
            [
                0.12,
                -0.05,
                -0.012,
                0.02,
                -0.06,
                0.24,
                0.3
            ],
            [
                0.5,
                -0.055,
                -0.02,
                0.02,
                -0.04,
                0.28,
                0.34
            ],
            [
                0.72,
                -0.05,
                -0.012,
                0.02,
                -0.05,
                0.24,
                0.26
            ],
            [
                1,
                0,
                0,
                0,
                0,
                0,
                0
            ]
        ],
        jolts: [
            [
                0.12,
                0.4
            ],
            [
                0.545,
                0.9
            ],
            [
                0.675,
                1.1
            ]
        ],
        heard: [
            [
                0.05,
                'free'
            ],
            [
                0.12,
                'slide'
            ],
            [
                0.545,
                'home'
            ],
            [
                0.675,
                'snap'
            ],
            [
                0.71,
                'whirl'
            ],
            [
                0.72,
                'wakes'
            ]
        ]
    }
};
export const CYCLE = {
    bolt: [
        [
            0.22,
            0
        ],
        [
            0.34,
            1
        ],
        [
            0.46,
            2
        ],
        [
            0.56,
            2
        ],
        [
            0.68,
            1
        ],
        [
            0.8,
            0
        ]
    ],
    right: [
        [
            0.08,
            null
        ],
        [
            0.21,
            BALL,
            LEVER
        ],
        [
            0.34,
            [
                -0.074,
                0.104,
                -0.115
            ],
            LEVER
        ],
        [
            0.46,
            [
                -0.074,
                0.104,
                -0.161
            ],
            LEVER
        ],
        [
            0.56,
            [
                -0.074,
                0.104,
                -0.161
            ],
            LEVER
        ],
        [
            0.68,
            [
                -0.074,
                0.104,
                -0.115
            ],
            LEVER
        ],
        [
            0.8,
            BALL,
            LEVER
        ],
        [
            0.96,
            null
        ]
    ],
    tilt: [
        [
            0.05,
            0,
            0,
            0,
            0,
            0,
            0
        ],
        [
            0.3,
            -0.03,
            0.006,
            0,
            0.05,
            0.1,
            0.16
        ],
        [
            0.7,
            -0.03,
            0.006,
            0,
            0.05,
            0.1,
            0.16
        ],
        [
            0.95,
            0,
            0,
            0,
            0,
            0,
            0
        ]
    ]
};
const soft = (t)=>t * t * t * (t * (6 * t - 15) + 10);
export function along(line, t, i = 1) {
    if (!line.length) return 0;
    let k = 0;
    while(k < line.length && line[k][0] <= t)k++;
    if (!k) return line[0][i];
    if (k === line.length) return line[k - 1][i];
    const [a, b] = [
        line[k - 1],
        line[k]
    ];
    return a[i] + (b[i] - a[i]) * soft((t - a[0]) / (b[0] - a[0]));
}
export const palm = (hold)=>({
        at: new THREE.Vector3(),
        thumb: new THREE.Vector3(),
        along: new THREE.Vector3(),
        hold,
        was: hold,
        closed: 1
    });
export function reach(goes, t, home, target) {
    let k = 0;
    while(k < goes.length && goes[k][0] <= t)k++;
    const [a, b] = [
        goes[Math.max(k - 1, 0)],
        goes[Math.min(k, goes.length - 1)]
    ];
    const [from, to] = [
        a?.[2] ?? home,
        b?.[2] ?? home
    ];
    const s = a && b && b[0] > a[0] ? soft(THREE.MathUtils.clamp((t - a[0]) / (b[0] - a[0]), 0, 1)) : 1;
    target.at.set(...a?.[1] ?? home.at).lerp(V.set(...b?.[1] ?? home.at), s);
    target.thumb.set(...from.thumb).normalize().lerp(V.set(...to.thumb).normalize(), s).normalize();
    target.along.set(...from.along).normalize().lerp(V.set(...to.along).normalize(), s).normalize();
    target.was = from.hold;
    target.hold = to.hold;
    target.closed = s;
}
const V = new THREE.Vector3();
