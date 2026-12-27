# @winrisef/jpegli-wasm

[English](https://github.com/WinriseF/jpegli-wasm/blob/next/README.md) · 简体中文

在浏览器和 Web Worker 中，使用编译为 WebAssembly 的 [JPEGli](https://github.com/google/jpegli) 将 sRGB `ImageData` 编码为 JPEG。

## Next 优化版

在 Chromium 单线程测试中，**Next 编码 1080p 和 4K 图片的速度达到稳定版 0.1.1 的 2.83～3.86 倍**。两个版本使用相同的 API 和默认参数，10,068 组回归测试生成的 JPEG 文件逐字节一致。[查看测速与精度报告](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.zh-CN.md)

安装优化版后，已有的 `encode` 调用可以直接沿用。

```sh
npm install @winrisef/jpegli-wasm@next
```

## 稳定版

默认安装的稳定版跟随上游 JPEGli。

```sh
npm install @winrisef/jpegli-wasm
```

如果已安装 Next，运行 `npm install @winrisef/jpegli-wasm@latest` 即可切回稳定版。

## 快速上手

将从 Canvas 获取的 `ImageData` 传给 `encode`，再用返回的字节数组创建 JPEG 文件。

```ts
import { encode } from "@winrisef/jpegli-wasm";

export async function encodeCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法获取 Canvas 2D 上下文");
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const output = await encode(imageData, {
    distance: 1,
    chromaSubsampling: "420",
    progressive: true,
  });
  return new Blob([output], { type: "image/jpeg" });
}
```

首次调用时，编码器会加载 npm 包内的 `jpegli.wasm`，后续调用复用同一实例。Vite 项目可直接导入。在 Next.js 中，请在客户端组件中调用，或在浏览器端动态导入。

## 在 Web Worker 中编码

WASM 初始化完成后，编码计算会占用调用线程。处理大图时，可以把编码放到专用 Worker 中，保持页面响应。

主线程文件 `main.ts`

```ts
const worker = new Worker(new URL("./encoder.worker.ts", import.meta.url), {
  type: "module",
});

worker.onmessage = ({ data }) => {
  if (data.error) console.error(data.error);
  else console.log(new Blob([data.output], { type: "image/jpeg" }));
};

export function encodeInWorker(imageData: ImageData) {
  worker.postMessage(imageData);
}
```

Worker 文件 `encoder.worker.ts`

```ts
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

## API 与参数

```ts
function encode(
  imageData: ImageDataLike,
  options?: EncodeOptions,
): Promise<Uint8Array<ArrayBuffer>>;
```

`imageData` 可以是浏览器的 `ImageData`，也可以是包含 `width`、`height` 和 `data` 的对象。宽高为正整数，`data` 使用 `Uint8Array` 或 `Uint8ClampedArray`，按 RGBA 排列，长度恰好为 `width * height * 4` 字节。输入使用 sRGB，若指定 `colorSpace`，请填 `"srgb"`。JPEG 编码会丢弃透明度，需要背景色时请先合成背景。

| 参数 | 默认值 | 作用 |
| --- | --- | --- |
| `distance` | `1` | 取值 0～25。值越小，画质越高。设为 0 仍是有损压缩。 |
| `chromaSubsampling` | `"444"` | 色度采样，可选 `"444"`、`"422"`、`"420"`、`"440"`。 |
| `progressive` | `true` | 开启渐进式 JPEG，设为 `false` 时使用顺序编码。 |
| `adaptiveQuantization` | `true` | 根据局部图像内容调整量化。 |
| `optimizeCoding` | `true` | 优化 Huffman 编码表。渐进模式会自动开启这项优化。 |

要关闭 Huffman 表优化，请同时设置 `progressive: false` 和 `optimizeCoding: false`。

浏览器需要支持 WebAssembly SIMD 和 ES2022。TypeScript 项目请使用 5.7 或更高版本。图片单边上限为 65,500 像素，实际可处理的尺寸取决于可用内存。如果 WASM 下载失败，再次调用 `encode` 即可重试。

Next 每次调用只读取一次编码选项。普通输入缓冲区请保留到 Promise 完成。多个 Worker 共享像素时，请在初始快照期间暂停写入。[查看优化原理](https://github.com/WinriseF/jpegli-wasm/blob/next/docs/optimization.md)

## 从源码构建与测试

npm 包已包含编译好的 WASM。开发本项目需要 Node.js 22.12+、Docker 和 Chrome 或 Chromium。可以用 `CHROME_PATH` 指定浏览器可执行文件。

构建环境固定使用 Emscripten `4.0.10` 和 JPEGli 提交 [`c7d342c2`](https://github.com/google/jpegli/commit/c7d342c25d3587ac0110c915989ad94f414b6c8d)。Docker 在 `linux/amd64` 环境中编译 C/C++ 和 WASM，宿主机负责编译 TypeScript。Next 在编译前应用 [编码器优化补丁](https://github.com/WinriseF/jpegli-wasm/blob/next/native/jpegli.patch)。

```sh
npm ci
npm run build
npm test
npm run test:exact
npm run test:package
npm run test:repro
npm pack --dry-run
```

- `npm test` 验证 JPEG 结构、编码参数、连续调用和独立 Worker。
- `npm run test:exact` 对照稳定版 0.1.1，逐字节比较 JPEG 文件，分别解码后再核对尺寸和像素。
- `npm run test:package` 安装实际打包文件，检查 TypeScript 类型，并在 Vite 和 Next.js 的开发及生产环境中测试页面和 Worker。
- `npm run test:repro` 执行两次无缓存 Docker 构建，核对两次产物及当前 WASM 和 JS 文件的 SHA-256。

## 版本维护

稳定版在 [main](https://github.com/WinriseF/jpegli-wasm/tree/main) 分支跟进上游，优化版在 [next](https://github.com/WinriseF/jpegli-wasm/tree/next) 分支维护。GitHub Actions 自动验证构建和测试，维护者手动发布各自的 npm 版本。[查看 Next 发布记录](https://github.com/WinriseF/jpegli-wasm/blob/next/RELEASE_CHECK.zh-CN.md)

## 许可证

封装代码采用 [MIT 许可证](https://github.com/WinriseF/jpegli-wasm/blob/next/LICENSE)。分发 WASM 时请保留[第三方声明](https://github.com/WinriseF/jpegli-wasm/blob/next/THIRD_PARTY_NOTICES.md)和 [licenses 目录](https://github.com/WinriseF/jpegli-wasm/tree/next/licenses)中的文件，包括 JPEGli 的专利授权。
