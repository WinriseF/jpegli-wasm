# @winrisef/jpegli-wasm

English · [简体中文](https://github.com/WinriseF/jpegli-wasm/blob/main/README.zh-CN.md)

Encode sRGB `ImageData` as JPEG in browsers and Web Workers with [JPEGli](https://github.com/google/jpegli) compiled to WebAssembly.

## Install the stable version

```bash
npm install @winrisef/jpegli-wasm
```

## Try Next

Next uses the same API and defaults as the stable version.

```bash
npm install @winrisef/jpegli-wasm@next
```

In [single-threaded Chromium benchmarks](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.md), Next encoded 1080p and 4K images **2.83–3.86× as fast as 0.1.1**. Both versions produced identical JPEG bytes in all 10,068 regression tests.

## Usage

Pass an sRGB `ImageData` object to `encode`.

```ts
import { encode } from "@winrisef/jpegli-wasm";

const bytes = await encode(imageData, { distance: 1, chromaSubsampling: "420" });
const blob = new Blob([bytes], { type: "image/jpeg" });
```

## Options

| Option | Default | Description |
| --- | --- | --- |
| `distance` | `1` | `0` to `25`, lower means higher quality |
| `chromaSubsampling` | `"444"` | `"444"`, `"422"`, `"420"`, or `"440"` |
| `progressive` | `true` | Encode progressive JPEGs |
| `adaptiveQuantization` | `true` | Adjust quantization to local detail |
| `optimizeCoding` | `true` | Optimize Huffman tables (always on in progressive mode) |

Alpha is discarded. Use a Web Worker for large images.

[MIT](https://github.com/WinriseF/jpegli-wasm/blob/main/LICENSE) · [Third-party notices](https://github.com/WinriseF/jpegli-wasm/blob/main/THIRD_PARTY_NOTICES.md)
