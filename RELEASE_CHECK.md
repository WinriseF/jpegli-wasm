# Next 0.1.2-opt.9

[简体中文](RELEASE_CHECK.zh-CN.md)

Next encoded 1080p and 4K images **2.83–3.86× as fast as 0.1.1**.
All 10,068 test cases produced identical JPEG bytes and decoded pixels in both versions.

```bash
npm install @winrisef/jpegli-wasm@next
```

## Browser measurements

| Resolution | Subsampling | 0.1.1 (ms) | Next (ms) | Speedup |
| --- | --- | ---: | ---: | ---: |
| 1920 × 1080 | 4:4:4 | 113.405 | 29.675 | 3.82× |
| 1920 × 1080 | 4:2:0 | 76.470 | 25.320 | 3.02× |
| 3840 × 2160 | 4:4:4 | 400.375 | 103.665 | 3.86× |
| 3840 × 2160 | 4:2:0 | 294.185 | 104.050 | 2.83× |

Median encode times were measured in single-threaded Chromium on crops of the same photograph at distance 1 over 45 runs per case.

[Timing data](docs/results/chromium-main.json) · [Output checks](docs/results/exact-opt9.json)
