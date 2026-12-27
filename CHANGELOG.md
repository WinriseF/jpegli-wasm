# Changelog

## 0.1.2

- Refresh the English and Simplified Chinese guides with stable and Next installation commands, a usage example and encoder options.
- Keep the encoder, JavaScript and TypeScript declarations identical to 0.1.1.

## 0.1.1

- Update JPEGli to `c7d342c2`, which zero-initializes encoder Huffman tables
  before populating them ([upstream #260](https://github.com/google/jpegli/pull/260)).

## 0.1.0

- Initial unofficial JPEGli browser/Worker encoder with prebuilt SIMD WASM.
- Typed RGBA input and distance, chroma sampling, progressive, adaptive
  quantization, and Huffman optimization controls.
- Fixed Docker/Emscripten/upstream inputs and independent reproducibility checks.
- Vite and Next.js development/production tarball integration tests.
- Upstream license texts and patent grant included.
