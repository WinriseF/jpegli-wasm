# @winrisef/jpegli-wasm

English · [简体中文](https://github.com/WinriseF/jpegli-wasm/blob/next/README.zh-CN.md)

Encode sRGB `ImageData` as JPEG in browsers and Web Workers with
[JPEGli](https://github.com/google/jpegli) compiled to WebAssembly.

## Next · faster encoding

**Next encodes 1080p and 4K images 2.83–3.86× as fast as v0.1.1** in our
[single-threaded Chromium benchmarks](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.md#browser-measurements).
The optimized build uses the same API and defaults. All 10,068 regression
cases produced byte-identical JPEGs.

Install **Next** to use the optimized encoder.

```sh
npm install @winrisef/jpegli-wasm@next
```

## Stable

The default package follows upstream JPEGli.

```sh
npm install @winrisef/jpegli-wasm
```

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
The first call loads the bundled `jpegli.wasm` file. Later calls reuse the same
module instance.

Use a module worker to keep the UI responsive.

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

Each option maps to the pinned JPEGli API.

- `distance` calls `jpegli_set_distance`.
- `chromaSubsampling` sets the JPEG component sampling factors used by JPEGli.
- `progressive` selects `jpegli_set_progressive_level(2)` or level `0`.
- `adaptiveQuantization` calls `jpegli_enable_adaptive_quantization`.
- `optimizeCoding` sets libjpeg-compatible `optimize_coding`.

JPEGli also optimizes Huffman tables in progressive mode, even when
`optimizeCoding` is false. To disable that optimization, set both
`progressive: false` and `optimizeCoding: false`.
The wrapper accepts distances from 0 to 25. JPEG compression remains lossy at
`distance: 0`.

The package requires a browser with WebAssembly SIMD and ES2022 support.
TypeScript consumers need TypeScript 5.7 or newer for typed ArrayBuffer views.
Encoding itself is synchronous on the calling thread after asynchronous WASM
initialization. Use a dedicated Worker for large images to keep the UI responsive.
Dimensions must be at most 65500 pixels per side. Memory limits may require much
smaller images.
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
to specify a custom executable). The npm package includes the compiled WASM.

## Maintaining the preview

The [Next encoder](https://github.com/WinriseF/jpegli-wasm/blob/next/docs/optimization.md)
uses the published stable package as its reference in development tests. GitHub Actions verifies pushes and pull requests. Publication is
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
