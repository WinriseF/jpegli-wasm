# Next preview · 0.1.2-opt.9

[0.1.2-opt.9](https://www.npmjs.com/package/@winrisef/jpegli-wasm/v/0.1.2-opt.9)
is available on npm under **next**. The stable channel stays on **0.1.1**.

```sh
npm install @winrisef/jpegli-wasm@next
```

| Input | Value |
| --- | --- |
| Stable reference | `@winrisef/jpegli-wasm@0.1.1` |
| JPEGli | [c7d342c2](https://github.com/google/jpegli/commit/c7d342c25d3587ac0110c915989ad94f414b6c8d) plus [preview patch](native/jpegli.patch) |
| Build | Emscripten 4.0.10, linux/amd64, [pinned Dockerfile](Dockerfile) |
| Reference WASM SHA-256 | `bced184c4c8e75651ab78b67ef1967158b474a218a53fbac3571c7768bdd9bc7` |
| Preview WASM SHA-256 | `1ebcde98e3220fda03cf3dd12f5b2bd590e91dbfd8a00224230aa43c14e39286` |

## Output checks

A clean development install pins 0.1.1 as the `jpegli-baseline` npm alias.
The [verification script](scripts/verify-exact.mjs) checks the public declarations,
compares entire JPEG files, and independently decodes each output to sRGB8
with sharp. It rejects any dimension or pixel difference. JPEG itself is lossy.
These checks compare two encoder versions using the same input and options.

| Suite | Baseline | Pairs | Compared pixels | JPEG mismatches | Different pixels |
| --- | --- | ---: | ---: | ---: | ---: |
| [Generated regression corpus](docs/results/exact-opt9.json) | 0.1.1 | 10,068 | 188,643,342 | 0 | 0 |
| Separate Linux CPU stress run | 0.1.0 | 156,020 | 13,088,506,588 | 0 | 0 |

The generated run used Node 24.22.1, seed 824683293, 768 fixed cases, 9,218
random cases, 14 limit cases, 64 row boundaries and four default-option
cases. Maximum absolute channel difference was zero. To repeat after building,
choose an unused output directory and leave `.cache/photo` empty.

```sh
RANDOM_CASES=9218 VERIFY_OUT=.cache/check npm run test:exact
```

The separate stress run compared the same preview WASM with the older
0.1.0 build on 1,538 generated inputs and 52 photographs. It included
1×1 images, 65,500-pixel strips, 4K, 8K and a 100,020,001-pixel synthetic
image at 47 settings. A 102,539,736-pixel photograph ran at four settings.
This is historical evidence from a separate harness. The repository ships
the generated regression suite. Neither suite guarantees equality for
every possible input or sufficient memory for every browser.

Seven Chromium browser tests passed, including a dedicated Worker, recovery
after errors and repeated calls. The local packed build also passed the
TypeScript Blob example and Vite and Next.js development and production
checks in the page and Worker. Firefox and Safari remain unverified.

## Browser measurements

Single-threaded Chromium 156.0.8078.79 on Linux x86-64, AMD EPYC 9V74.
The two resolutions are crops of the same photograph. Distance 1, progressive
encoding, adaptive quantization and optimized Huffman tables enabled.
Each row pools three batches of 15 timed calls per build after three warmups
per batch, alternating execution order. Times are medians from ready RGBA to
returned JPEG. Relative throughput is the ratio of the two medians.

| Input | Chroma | 0.1.1 ms | Preview ms | Relative throughput | WASM capacity MiB, stable → preview |
| --- | --- | ---: | ---: | ---: | ---: |
| 1920 × 1080 | 4:4:4 | 113.405 | 29.675 | 3.82× | 27.75 → 16.00 |
| 1920 × 1080 | 4:2:0 | 76.470 | 25.320 | 3.02× | 23.13 → 16.00 |
| 3840 × 2160 | 4:4:4 | 400.375 | 103.665 | 3.86× | 116.38 → 49.00 |
| 3840 × 2160 | 4:2:0 | 294.185 | 104.050 | 2.83× | 88.06 → 48.00 |

Capacity measures the largest end-of-batch WASM linear memory in these
runs. Browser process memory and peak allocation can be higher. Scheduling
varied on the shared CPU. A 31×17 input at 4:2:0 reached only 1.09×.
See [photo timings](docs/results/chromium-main.json) and [additional inputs](docs/results/chromium-general.json)
for individual rounds and P95. The historical build identifier `isolate28`
corresponds to the preview hash above. Input images are excluded.

```sh
node scripts/bench-summary.mjs docs/results/chromium-*.json
npm run bench:browser -- --out .cache/bench.json
node scripts/bench-summary.mjs .cache/bench.json
```

The second command uses generated tiny, flat and noise samples. See
[optimization notes](docs/optimization.md) for custom input files.

## Published package verification

The [build from source](https://github.com/WinriseF/jpegli-wasm/actions/runs/52061838960)
reproduced the preview WASM digest. A fresh installation from npm passed all
seven Chromium tests and 2,318 byte and pixel comparisons against 0.1.1.
The decoded images matched at all 59,697,219 pixel positions.

- [Source commit](https://github.com/WinriseF/jpegli-wasm/commit/9528790e4bd1548fae4db2278d52202bacf6aaf2)
- npm tarball integrity `sha512-/SWPrCHZIee4jC3QE5Y1PEPaDHBbpAEw/KrE6jd4zcEoCUD1buG87pT5qko4agJ/Fg3VMLu4O5i6m134BAKhug==`

## Before the next preview release

1. Check out the reviewed `next` commit. Run the [development checks](README.md#development-verification),
   including two clean Docker builds with `npm run test:repro`. Compare the
   generated assets to the recorded hashes before using these results.
2. Confirm the intended prerelease version is unused and record the existing
   registry tags. Inspect the tarball inventory. Only runtime files, metadata,
   notices, licenses and package documentation belong in the tarball.
3. When publication is authorized, publish the verified tarball with an
   explicit `--tag next`. Verify `latest` still points to the previous stable
   release. The verification workflow has no publishing step.

```sh
npm view @winrisef/jpegli-wasm dist-tags versions
tarball=$(npm pack --ignore-scripts --silent)
tar -tzf "$tarball"
npm publish "./$tarball" --access public --tag next
npm view @winrisef/jpegli-wasm dist-tags
```

If a preview regresses, move only `next` back to the last verified preview.
For the first preview, remove that tag if there is no earlier preview.
Pinned consumers can switch to `@winrisef/jpegli-wasm@latest` explicitly.
Publish fixes under a new version. Keep `main` and `latest` independent.
