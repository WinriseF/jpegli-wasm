# 0.1.0 发布验收

验收日期：2026-09-15。未执行 npm publish。

## 固定构建输入

- JPEGli：`031a0077f5799a6041004267fc12b956c1f52a20`
- Emscripten：`4.0.10`，镜像 digest 见 Dockerfile。
- 构建平台：`linux/amd64`。
- Highway：`271a9a0ed9de1232d9117f1572c3fe28f8542ec1`
- libjpeg-turbo headers：`8ecba3647edb6dd940463fedf38ca33a8e2a73d1`
- skcms（仅配置依赖，未链接）：`96d9171c94b937a1b5f0293de7309ac16311b722`

```sh
docker build --target artifacts --output type=local,dest=. .
```

WASM 为 148187 字节（约 144.7 KiB）。两次独立无缓存 Docker 构建，以及
当前 dist，WASM 和生成 JS 的 SHA-256 一致：

```text
jpegli.wasm f708b8b84d7fc43779b6693d98acef59f5936b02f8974ec4d5d18fc8567eaf7c
jpegli.js   3f47d6fc84af8355a4670e21f4d0a89f4e8226ba493e6c5a3481edce5b9ac6cc
```

## API 与参数

```ts
encode(imageData: ImageDataLike, options?: EncodeOptions): Promise<Uint8Array<ArrayBuffer>>;
```

完整类型和使用示例见 README。输入为 sRGB RGBA，alpha 丢弃，编码在调用线程执行。

| 参数 | 默认值 | JPEGli 映射 |
| --- | --- | --- |
| distance | 1 | jpegli_set_distance；wrapper 范围 0..25 |
| chromaSubsampling | 444 | 组件采样因子；444/422/420/440 |
| progressive | true | jpegli_set_progressive_level，2 或 0 |
| adaptiveQuantization | true | jpegli_enable_adaptive_quantization |
| optimizeCoding | true | optimize_coding；progressive 时仍优化 Huffman 表 |

## 已执行的验证

- `npm run build`：成功，所有 C/C++/WASM 编译在 Docker 内。
- `npm test`：5/5 通过。
- JPEG 可被浏览器解码；distance 0.5 输出 8758 字节，distance 3 输出 3011 字节。
- progressive SOF2 / sequential SOF0，以及四种 chroma 因子均通过验证。
- AQ 与 sequential Huffman 优化开关均改变输出。
- 1000 次原生编码 + 100 次错误清理：实际存活分配量 262196 → 262196 字节；
  WASM 容量 16777216 → 16777216 字节（包含复用的输入缓冲区）。
- 公开 API 100 次 Promise.all 调用、输出所有权、非法参数、distance 边界、
  2048×1536 图片、失败下载重试、Dedicated Worker：通过。
- `npm run test:package`：真实 tarball 普通 npm 安装通过，无消费者编译步骤。
- TypeScript 5.9.2 的 Blob 示例检查通过。
- Vite 8.3.0：开发服务器和生产 preview 的页面/Worker 均通过。
- Next.js 16.3.5（Turbopack）：dev、build（含类型检查与预渲染）、start 的页面/Worker 均通过。
- 浏览器验收使用本机 Chromium；不声称已实测所有浏览器版本。
- `npm run test:repro`：两次独立无缓存构建哈希一致。
- `npm pack --dry-run`：成功，包含 prepack 的构建及测试。
- `npm audit --omit=dev`：0 vulnerabilities；包无运行时 npm 依赖。

## npm 包内容

`winrisef-jpegli-wasm-0.1.0.tgz`：86728 字节；解包后 231954 字节；16 文件。
SHA-1：`945b9b51074d6f42c697e852d1c781ec0d79499c`。

```text
CHANGELOG.md
LICENSE
README.md
THIRD_PARTY_NOTICES.md
package.json
dist/index.d.ts
dist/index.js
dist/index.js.map
dist/jpegli.js
dist/jpegli.wasm
licenses/EMSCRIPTEN-LICENSE
licenses/HIGHWAY-LICENSE
licenses/JPEGLI-LICENSE
licenses/JPEGLI-PATENTS
licenses/LIBJPEG-TURBO-LICENSE.md
licenses/README.ijg
```

Wrapper 为 MIT；JPEGli 的 BSD 文本和 PATENTS grant、Highway 的许可证、
libjpeg-turbo/IJG 和 Emscripten 文本原样附带。README 明确非 Google 官方产品。

## 发布前 checklist

- [x] 预编译 WASM、类型、ESM exports 和发布白名单完整。
- [x] 核心测试、实际 npm 消费者测试、复现构建及 pack 预检通过。
- [x] 许可证、PATENTS、第三方说明及非官方声明完整。
- [x] 本地发布不会强制请求仅适用于 CI 的 provenance。
- [x] 自动验证与手动发布工作流已提供；push 不会触发 npm publish。
- [ ] 实际发布时使用有 `@winrisef` 权限的 npm 账号并完成 npm 要求的认证。
- [ ] 若选择 CI 发布，先配置 trusted publisher 或 NPM_TOKEN 及 npm environment。

以上最后两项属于发布账号配置，本次没有修改凭据或执行发布。
工程产物状态：READY TO PUBLISH。
