# Spike

A throwaway prototype, dense on purpose. It answers whether the viewer is feasible; it is not the base of the library.

- `src/core/`: the engine, without a framework. `src/ng/`, `src/other/`: Angular, React and Vue on top of it.
- `first/`: the first, Angular-only version, and `engine-v1.ts`, the shared engine before the fixes.
- `make-pdf.mjs` and `heavy.mjs` write `public/big.pdf` and `public/heavy.pdf`. `public/real.pdf` is any real document:
  it is not in the repository.
- `patch.mjs` turned `engine-v1.ts` into the version with the queue. `variant.mjs` and `variant4.mjs` add switches to that
  version for `measure3.mjs` and `measure4.mjs`: they no longer apply to `engine.ts`, which has the last fix as well.
- `public/bench.js`, `serve.mjs` and `bench-installed.mjs` measure in real browsers and phones. The results are in `results/` and
  explained in [browsers.md](../browsers.md); `show.mjs` prints them.

## Results of 2026-12-28

Headless Chromium on one Windows machine, window of 1000×900, pdf.js 6.5.438, medians of 5 alternated runs.
"First ink" is the first visible drawing. "Blocked" is the full length of the tasks over 50 ms during 150 scroll steps
and the 1.5 s after them.

`measure5.mjs`, the engine as it is here, against ng2-pdf-viewer 11.1.0:

|                            | First ink, ms | Frame p95, ms | Longest frame, ms | Blocked, ms |
| :------------------------- | ------------: | ------------: | ----------------: | ----------: |
| ours, render worker, big   |           270 |            18 |                21 |           0 |
| ng2, render worker, big    |           313 |            18 |                22 |           0 |
| ours, main thread, big     |           247 |            18 |                24 |           0 |
| ng2, main thread, big      |           326 |            24 |                33 |           0 |
| ours, render worker, heavy |           806 |            19 |                41 |           0 |
| ng2, render worker, heavy  |           696 |            32 |                49 |           0 |
| ours, main thread, heavy   |           705 |            72 |                87 |           0 |
| ng2, main thread, heavy    |           635 |            74 |                88 |         170 |

`measure4.mjs`, heavy file on the main thread: which change made it block.

| Queue | Canvas attached before drawing | First ink, ms | Blocked, ms | Blocked, the 5 runs          |
| :---- | :----------------------------- | ------------: | ----------: | :--------------------------- |
| no    | no                             |          1767 |          66 | 66, 169, 384, 58, 0          |
| no    | yes                            |           325 |        3466 | 3466, 3594, 7720, 2602, 3126 |
| yes   | no                             |           805 |         174 | 127, 355, 174, 56, 373       |
| yes   | yes                            |           337 |        3741 | 3741, 3218, 5892, 3686, 4235 |

Known defect: `goTo(40)` on the 40 pages of the heavy file reports page 39.
