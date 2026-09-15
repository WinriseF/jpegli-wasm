# @winrisef/jpegli-wasm

A small ESM browser package that encodes sRGB `ImageData` with
[JPEGli](https://github.com/google/jpegli) compiled to WebAssembly.

> This is an independent, third-party wrapper. It is not an official Google
> product and is not endorsed or supported by Google.

The package contains the compiled `.wasm`; consumers do not need Docker,
CMake, or Emscripten. It does not use `cjpegli`, Emscripten FS, MozJPEG,
canvas encoding, `@jsquash/jpeg`, or a fallback encoder.

## Install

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
The first call fetches and instantiates `jpegli.wasm`; later calls reuse that
module instance.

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
): Promise<Uint8Array>;
```

The input must contain exactly `width * height * 4` interleaved RGBA bytes.
Only sRGB input is supported in this first release; alpha is ignored by JPEG.

Every option maps to JPEGli's pinned API:

- `distance` calls `jpegli_set_distance`.
- `chromaSubsampling` sets the JPEG component sampling factors used by JPEGli.
- `progressive` selects `jpegli_set_progressive_level(2)` or level `0`.
- `adaptiveQuantization` calls `jpegli_enable_adaptive_quantization`.
- `optimizeCoding` sets libjpeg-compatible `optimize_coding`.

## Reproducible WASM build

- JPEGli commit: `031a0077f5799a6041004267fc12b956c1f52a20`
- Emscripten: `4.0.10`

```sh
docker build --target artifacts --output type=local,dest=. .
```

All C/C++ and WebAssembly compilation happens in the pinned Emscripten Docker
image. The image checks out the exact JPEGli commit and its exact submodule
revisions. TypeScript compilation is the only native host build step.

## Development verification

```sh
npm ci
npm run build
npm test
npm pack --dry-run
```

The browser suite checks JPEG structure, distance-dependent output,
progressive/sequential SOF markers, all exposed chroma sampling factors,
repeated encoding, and a real dedicated worker.

## Licensing

The wrapper source is MIT licensed. The packaged JPEGli/Highway-derived
WebAssembly remains subject to the upstream notices in
`THIRD_PARTY_NOTICES.md` and `licenses/`, including JPEGli's `PATENTS` grant.
Redistributions must retain those files. See those texts for the controlling
terms.

