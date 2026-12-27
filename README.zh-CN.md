# @winrisef/jpegli-wasm

[English](https://github.com/WinriseF/jpegli-wasm/blob/main/README.md) · 简体中文

在浏览器和 Web Worker 中使用 WebAssembly 版 [JPEGli](https://github.com/google/jpegli) 将 sRGB `ImageData` 编码为 JPEG。

## 安装稳定版

```bash
npm install @winrisef/jpegli-wasm
```

## 试用 Next 优化版

Next 与稳定版使用相同的 API 和默认参数。

```bash
npm install @winrisef/jpegli-wasm@next
```

在 [Chromium 单线程测试](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.zh-CN.md)中，Next 编码 1080p 和 4K 图片的速度达到稳定版 0.1.1 的 **2.83～3.86 倍**。10,068 组回归测试中，两个版本生成的 JPEG 逐字节一致。

## 用法

将 sRGB `ImageData` 对象传给 `encode`。

```ts
import { encode } from "@winrisef/jpegli-wasm";

const bytes = await encode(imageData, { distance: 1, chromaSubsampling: "420" });
const blob = new Blob([bytes], { type: "image/jpeg" });
```

## 参数

| 参数名 | 默认值 | 说明 |
| --- | --- | --- |
| `distance` | `1` | `0` 到 `25`，越小画质越高 |
| `chromaSubsampling` | `"444"` | `"444"`、`"422"`、`"420"` 或 `"440"` |
| `progressive` | `true` | 渐进式 JPEG |
| `adaptiveQuantization` | `true` | 根据局部细节调整量化 |
| `optimizeCoding` | `true` | 优化 Huffman 表（渐进模式始终优化） |

编码时会丢弃透明度。处理大图时，建议使用 Web Worker。

[MIT](https://github.com/WinriseF/jpegli-wasm/blob/main/LICENSE) · [第三方声明](https://github.com/WinriseF/jpegli-wasm/blob/main/THIRD_PARTY_NOTICES.md)
