# @winrisef/jpegli-wasm

A small ESM browser package that encodes sRGB `ImageData` with
[JPEGli](https://github.com/google/jpegli) compiled to WebAssembly.

> This is an independent, third-party wrapper. It is not an official Google
> product and is not endorsed or supported by Google.

The package contains the compiled `.wasm`; consumers do not need Docker,
CMake, or Emscripten. It does not use `cjpegli`, Emscripten FS, MozJPEG,
canvas encoding, `@jsquash/jpeg`, or a fallback encoder.

## Release channels

This is the **Next** branch, currently **0.1.2-opt.9**. Both channels expose the same
`encode` API and defaults. The project maintains the SIMD optimizations in this
branch independently of upstream JPEGli.

| Channel | Source | What you get |
| --- | --- | --- |
| Stable · `latest` | [main](https://github.com/WinriseF/jpegli-wasm/tree/main) | A browser wrapper around a pinned upstream JPEGli revision |
| Optimized preview · `next` | [next](https://github.com/WinriseF/jpegli-wasm/tree/next) | The same revision with a separately maintained encoder patch |

**Preview status** · The Git branch can be tested before an npm preview is
published. Check the registry tags before choosing a channel.

```sh
npm view @winrisef/jpegli-wasm dist-tags
npm install @winrisef/jpegli-wasm
```

To opt in once the `next` tag is available, use
`npm install @winrisef/jpegli-wasm@next`. For repeatable deployments, pin the
specific published preview with `--save-exact`. To switch back, use
`npm install @winrisef/jpegli-wasm@latest`.

To try this source snapshot now, clone the branch and build the tarball with
the development tools listed below. Install that tarball in your consumer app.

```sh
git clone --branch next --single-branch https://github.com/WinriseF/jpegli-wasm.git
cd jpegli-wasm
npm ci
npm run build
npm test
npm run test:exact
npm pack --ignore-scripts
```

On two crops of one photograph, single-threaded Chromium encoding was
**2.83–3.86×** as fast as 0.1.1. Results vary with content, size and sampling.
The WASM asset grows from 148,197 to 179,536 bytes. See the
[measurements and exact-output checks](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.md)
and [implementation notes](https://github.com/WinriseF/jpegli-wasm/blob/next/docs/optimization.md).

## Usage

```ts
import { encode } from "@winrisef/jpegli-wasm";

const output = await encode(imageData, {
  distance: 1.0,
  chromaSubsampling: "420",
  progressive: true,
});

const blob = new Blob([output], { type: "image/jpeg" });
```

`encode` works in browsers and dedicated workers. With Next.js, call it from a
Client Component or a browser-only dynamic import. Vite can import it normally.
The first call fetches and instantiates `jpegli.wasm`; later calls reuse that
module instance.

For a worker, create a module worker with your bundler:

```ts
// main.ts
const worker = new Worker(new URL("./encoder.worker.ts", import.meta.url), {
  type: "module",
});
worker.onmessage = ({ data }) => {
  if (data.error) console.error(data.error);
  else console.log(new Blob([data.output], { type: "image/jpeg" }));
};
worker.postMessage(imageData);

// encoder.worker.ts
import { encode } from "@winrisef/jpegli-wasm";
self.onmessage = async ({ data }) => {
  try {
    const output = await encode(data, { distance: 1, chromaSubsampling: "420" });
    self.postMessage({ output }, { transfer: [output.buffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
```

## API

```ts
type ChromaSubsampling = "444" | "422" | "420" | "440";

interface ImageDataLike {
  readonly data: Uint8Array | Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly colorSpace?: string;
}

interface EncodeOptions {
  readonly distance?: number; // 0..25, default 1.0; lower is higher quality
  readonly chromaSubsampling?: ChromaSubsampling; // default "444"
  readonly progressive?: boolean; // default true
  readonly adaptiveQuantization?: boolean; // default true
  readonly optimizeCoding?: boolean; // default true
}

function encode(
  imageData: ImageDataLike,
  options?: EncodeOptions,
): Promise<Uint8Array<ArrayBuffer>>;
```

The input must contain exactly `width * height * 4` interleaved RGBA bytes.
The encoder accepts sRGB input and discards alpha.

Every option maps to JPEGli's pinned API:

- `distance` calls `jpegli_set_distance`.
- `chromaSubsampling` sets the JPEG component sampling factors used by JPEGli.
- `progressive` selects `jpegli_set_progressive_level(2)` or level `0`.
- `adaptiveQuantization` calls `jpegli_enable_adaptive_quantization`.
- `optimizeCoding` sets libjpeg-compatible `optimize_coding`.

JPEGli also optimizes Huffman tables in progressive mode, even when
`optimizeCoding` is false. To disable that optimization, set both
`progressive: false` and `optimizeCoding: false`.
`distance: 0` does not mean lossless JPEG. The wrapper accepts 0..25; this is
the supported wrapper range, not a claim that upstream enforces these bounds.

The package requires a browser with WebAssembly SIMD and ES2022 support.
TypeScript consumers need TypeScript 5.7 or newer for typed ArrayBuffer views.
Encoding itself is synchronous on the calling thread after asynchronous WASM
initialization. Use a dedicated Worker for large images to keep the UI responsive.
Dimensions must be at most 65500 pixels per side. Memory limits may require much
smaller images. Alpha is discarded, not composited onto a background.
Failed WASM downloads can be retried by calling `encode` again.

The optimized adapter reads encoding options once per call. If your pixel array
is shared between Workers, synchronize writers during the initial snapshot.
Keep ordinary input buffers intact until the encode Promise settles.

## Reproducible WASM build

- JPEGli commit: `c7d342c25d3587ac0110c915989ad94f414b6c8d`
- Emscripten: `4.0.10`

```sh
docker build --target artifacts --output type=local,dest=. .
```

All C/C++ and WebAssembly compilation happens in the pinned Emscripten Docker
image. The image checks out the exact JPEGli commit and its exact submodule
revisions and applies `native/jpegli.patch`. TypeScript compilation is the only native host build step.

## Development verification

```sh
npm ci
npm run build
npm test
npm run test:exact
npm run test:package
npm run test:repro
npm pack --dry-run
```

The browser suite checks JPEG structure, distance-dependent output,
progressive/sequential SOF markers, all exposed chroma sampling factors,
repeated encoding, and a real dedicated worker.

`test:package` installs an actual tarball with normal npm lifecycle behavior,
type-checks the Blob example, and verifies browser and Worker encoding through
Vite and Next.js in development and production. It uses the pinned development
dependencies in this repository and keeps generated fixtures under `.cache/`.
`test:repro` compares two independent no-cache Docker builds and the working
WASM/JS artifacts by SHA-256. The Docker build uses linux/amd64 on every host.
Development requires Node.js 22.12+, Docker, and Chrome/Chromium (set `CHROME_PATH`
if it is not at a standard location). npm consumers do not need these tools.

## Maintaining the preview

The `next` branch uses the published stable package as a development-only
reference. GitHub Actions verifies pushes and pull requests. Publication is
manual. Upstream updates land on `main` first. Refresh the patch and repeat
the comparisons on `next` before publishing another preview.

See the [release checklist](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.md)
for the explicit npm tag, reproducibility checks and rollback procedure.

## Licensing

The wrapper source is MIT licensed. The packaged JPEGli/Highway-derived
WebAssembly remains subject to the upstream notices in
`THIRD_PARTY_NOTICES.md` and `licenses/`, including JPEGli's `PATENTS` grant.
Redistributions must retain those files. See those texts for the controlling
terms.
