# Changelog

## 0.1.2-opt.9 (Next preview)

- Keep the public API, TypeScript declarations, defaults and single-threaded
  Worker support of 0.1.1. The stable channel follows the upstream encoder.
- Process RGBA rows in bounded batches, specialize SIMD color conversion,
  adaptive quantization, DCT and entropy coding, and compact sparse chroma
  data on eligible progressive 4:4:4 images.
- Add a pinned 0.1.1 regression suite for JPEG bytes and decoded pixels,
  input ownership tests and an alternating-order browser benchmark.
- Increase the WASM asset from 148,197 to 179,536 bytes. The preview patch
  is maintained independently of the upstream project.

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
