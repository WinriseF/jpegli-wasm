# How the Next encoder works

The stable wrapper builds a pinned [JPEGli revision](https://github.com/google/jpegli/tree/c7d342c25d3587ac0110c915989ad94f414b6c8d).
The preview applies [one local patch](../native/jpegli.patch) to that revision.
The public input is sRGB RGBA8. The accelerated code relies on this input
domain and single-threaded WASM SIMD. Other JPEGli applications can accept
different inputs and should recheck those assumptions before reusing a change.

## Where work is saved

1. **Input and color conversion.** [The adapter](../src/index.ts) stages whole
   scanlines in up to 256 KiB of input scratch space. The wrapper checks the
   row order and exposes output only after the last row. SIMD operations
   extract four RGB triples at a time and compute YCbCr. A short tail reads
   only valid bytes. Shared inputs require a private snapshot.
2. **Adaptive quantization.** The encoder accumulates local differences for
   four adjacent rows in registers. It reuses the neighborhood pointers and
   avoids storing each partial sum in a temporary image.
3. **Transform and rounding.** A fully constant 8×8 block has zero AC
   coefficients. The fast path verifies all 64 samples before taking that
   shortcut. Other blocks use a DCT layout designed for quantization and
   Zigzag output. DC ties round away from zero. AC ties round to even.
4. **Chroma bounds.** After the first DCT pass, a conservative bound can
   establish that the upper vertical frequencies will quantize to zero.
   The remaining high horizontal frequencies are checked with the quantizer
   masks. An inconclusive bound falls back to the full calculation.
5. **Progressive scans.** Separate planes store DC and the first two AC
   coefficients. Eligible 4:4:4 scans can keep only the remaining nonempty
   chroma records with their positions. Skipped zero runs still advance the
   JPEG coding state. Separate loops serve indexed and ordinary layouts.

The compact path checks the standard 13-scan sequence, YCbCr layout, sampling
factors and other preconditions in `CanPackChroma`. It requires at least 4,096
luma blocks and at most 4 MiB for the low-frequency planes. Subsampled images
use ordinary coefficient storage. Noise can leave most high frequencies
populated, so the memory benefit varies by image. The input scratch limit
does not bound total memory.

## Reading the benchmark

[Recorded measurements](../RELEASE_CHECK.md) time a full call to `encode`.
They include JS/WASM transfers and omit network fetch, initial compilation,
decoding and quality scoring. They do not isolate the cost of each change.
The public API still runs on the calling thread. Use a dedicated module Worker
for large images.

To compare your own inputs, provide a JSON map of sample names to tightly
packed RGBA8 files. File paths are relative to the manifest.

```json
{
  "scene": {
    "width": 1920,
    "height": 1080,
    "source": "Local photograph",
    "path": "scene.rgba"
  }
}
```

```sh
npm run bench:browser -- --inputs .cache/images.json --samples scene --sampling 444,420 --out .cache/scene.json
node scripts/bench-summary.mjs .cache/scene.json
```

The local HTTP server binds to loopback. Results include hashes and the
source labels you provide. A failing run can write raw inputs and outputs
under the report directory. Keep private samples and failure artifacts local.
