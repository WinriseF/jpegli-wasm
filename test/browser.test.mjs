import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { platform } from "node:os";
import { extname, join, normalize } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";

const root = fileURLToPath(new URL("../", import.meta.url));
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
};

function chromeExecutable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = platform() === "win32"
    ? [
        "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
        "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      ]
    : platform() === "darwin"
      ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  const executable = candidates.find(existsSync);
  if (!executable) {
    throw new Error("Chrome/Chromium was not found; set CHROME_PATH to its executable");
  }
  return executable;
}

let browser;
let origin;
let server;

before(async () => {
  server = createServer((request, response) => {
    const requestPath = new URL(request.url ?? "/", "http://localhost").pathname;
    const relativePath = requestPath === "/" ? "test/index.html" : requestPath.slice(1);
    const absolutePath = normalize(join(root, relativePath));
    if (!absolutePath.startsWith(normalize(root)) || !existsSync(absolutePath) || statSync(absolutePath).isDirectory()) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.setHeader("Content-Type", mimeTypes[extname(absolutePath)] ?? "application/octet-stream");
    import("node:fs").then(({ createReadStream }) => createReadStream(absolutePath).pipe(response));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({
    executablePath: chromeExecutable(),
    headless: true,
    args: ["--enable-precise-memory-info", "--js-flags=--expose-gc"],
  });
});

after(async () => {
  await browser?.close();
  await new Promise((resolve, reject) => server?.close((error) => error ? reject(error) : resolve()));
});

async function newPage() {
  const page = await browser.newPage();
  await page.goto(origin);
  return page;
}

test("encodes valid JPEG and applies distance, progressive, and chroma options", async (t) => {
  const page = await newPage();
  const result = await page.evaluate(async () => {
    const { encode } = await import("/dist/index.js");

    function pixels(width, height) {
      const data = new Uint8ClampedArray(width * height * 4);
      let state = 0x12345678;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
          const offset = (y * width + x) * 4;
          data[offset] = (x * 3 + (state & 63)) & 255;
          data[offset + 1] = (y * 5 + ((state >>> 8) & 63)) & 255;
          data[offset + 2] = (x + y + ((state >>> 16) & 127)) & 255;
          data[offset + 3] = 255;
        }
      }
      return new ImageData(data, width, height);
    }

    function frame(bytes) {
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("missing SOI");
      let offset = 2;
      while (offset + 4 <= bytes.length) {
        while (bytes[offset] === 0xff) offset += 1;
        const marker = bytes[offset++];
        if (marker === 0xd9 || marker === 0xda) break;
        if (marker >= 0xd0 && marker <= 0xd7) continue;
        const length = (bytes[offset] << 8) | bytes[offset + 1];
        if (marker === 0xc0 || marker === 0xc2) {
          const componentCount = bytes[offset + 7];
          const factors = [];
          let componentOffset = offset + 8;
          for (let index = 0; index < componentCount; index += 1) {
            factors.push(bytes[componentOffset + 1]);
            componentOffset += 3;
          }
          return {
            marker,
            height: (bytes[offset + 3] << 8) | bytes[offset + 4],
            width: (bytes[offset + 5] << 8) | bytes[offset + 6],
            factors,
          };
        }
        if (length < 2) throw new Error("invalid segment length");
        offset += length;
      }
      throw new Error("missing SOF marker");
    }

    const image = pixels(96, 64);
    const highQuality = await encode(image, { distance: 0.5, progressive: true, chromaSubsampling: "444" });
    const lowQuality = await encode(image, { distance: 3, progressive: true, chromaSubsampling: "444" });
    const sequential = await encode(image, { distance: 1, progressive: false, chromaSubsampling: "444" });
    const samples = {};
    for (const sampling of ["444", "422", "420", "440"]) {
      samples[sampling] = frame(await encode(image, { chromaSubsampling: sampling })).factors;
    }

    const bitmap = await createImageBitmap(new Blob([highQuality], { type: "image/jpeg" }));
    const decodedSize = [bitmap.width, bitmap.height];
    bitmap.close();

    return {
      soi: [highQuality[0], highQuality[1]],
      eoi: [highQuality.at(-2), highQuality.at(-1)],
      decodedSize,
      highLength: highQuality.length,
      lowLength: lowQuality.length,
      outputsDiffer: highQuality.length !== lowQuality.length || highQuality.some((value, index) => value !== lowQuality[index]),
      progressive: frame(highQuality),
      sequential: frame(sequential),
      samples,
    };
  });
  await page.close();

  assert.deepEqual(result.soi, [0xff, 0xd8]);
  assert.deepEqual(result.eoi, [0xff, 0xd9]);
  assert.deepEqual(result.decodedSize, [96, 64]);
  assert.ok(result.highLength > 100);
  assert.ok(result.lowLength > 100);
  assert.equal(result.outputsDiffer, true);
  assert.equal(result.progressive.marker, 0xc2);
  assert.equal(result.sequential.marker, 0xc0);
  assert.deepEqual(result.samples, {
    "444": [0x11, 0x11, 0x11],
    "422": [0x21, 0x11, 0x11],
    "420": [0x22, 0x11, 0x11],
    "440": [0x12, 0x11, 0x11],
  });
  t.diagnostic(`distance 0.5: ${result.highLength} bytes; distance 3: ${result.lowLength} bytes`);
});

test("repeated encoding stabilizes without obvious memory growth", async (t) => {
  const page = await newPage();
  const result = await page.evaluate(async () => {
    const { default: createModule } = await import("/dist/jpegli.js");
    const width = 256;
    const height = 256;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < data.length; index += 4) {
      const pixel = index >>> 2;
      data[index] = (pixel * 17) & 255;
      data[index + 1] = (pixel * 31) & 255;
      data[index + 2] = (pixel * 47) & 255;
      data[index + 3] = 255;
    }
    const module = await createModule();
    const pointer = module._malloc(data.length);
    module.HEAPU8.set(data, pointer);
    const run = () => {
      const status = module._jpegli_wasm_encode(pointer, width, height, 1, 0, 1, 1, 1);
      if (status !== 0) throw new Error(`native encode failed with status ${status}`);
      const length = module._jpegli_wasm_output_size();
      module._jpegli_wasm_release_output();
      return length;
    };
    for (let index = 0; index < 10; index += 1) run();
    const before = module.HEAPU8.byteLength;
    const allocatedBefore = module._jpegli_wasm_memory_used();
    let expectedLength = 0;
    for (let index = 0; index < 1000; index += 1) {
      const length = run();
      expectedLength ||= length;
      if (length !== expectedLength) throw new Error("non-deterministic output size");
    }
    const after = module.HEAPU8.byteLength;
    const allocatedAfter = module._jpegli_wasm_memory_used();
    for (let index = 0; index < 100; index += 1) {
      // Invalid sampling fails after compressor creation: exercise cleanup.
      if (module._jpegli_wasm_encode(pointer, width, height, 1, 99, 1, 1, 1) !== 1) throw new Error("Expected native validation error");
    }
    const allocatedAfterErrors = module._jpegli_wasm_memory_used();
    module._free(pointer);
    return { before, after, expectedLength, allocatedBefore, allocatedAfter, allocatedAfterErrors };
  });
  await page.close();

  assert.ok(result.expectedLength > 100);
  assert.equal(result.after, result.before,
    `WASM heap grew from ${result.before} to ${result.after} bytes after warmup`);
  assert.equal(result.allocatedAfter, result.allocatedBefore);
  assert.equal(result.allocatedAfterErrors, result.allocatedBefore);
  t.diagnostic(`1000 encodes + 100 errors: live allocations ${result.allocatedBefore} -> ${result.allocatedAfterErrors}; heap ${result.before} -> ${result.after}`);
});

test("public API validates input, preserves outputs, and recovers after errors", async () => {
  const page = await newPage();
  const result = await page.evaluate(async () => {
    const { encode } = await import("/dist/index.js");
    const image = { width: 97, height: 65, data: new Uint8Array(97 * 65 * 4) };
    let state = 123;
    for (let i = 0; i < image.data.length; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      image.data[i] = state >>> 24;
    }
    const bad = [
      () => encode(null), () => encode({ ...image, width: 0 }),
      () => encode({ ...image, width: 65501 }),
      () => encode({ ...image, data: new Uint8Array(3) }),
      () => encode({ ...image, colorSpace: "display-p3" }),
      () => encode(image, null), () => encode(image, { distance: NaN }),
      () => encode(image, { distance: 26 }), () => encode(image, { distance: -1 }),
      () => encode(image, { progressive: "false" }),
      () => encode(image, { adaptiveQuantization: 0 }),
      () => encode(image, { optimizeCoding: null }),
      () => encode(image, { chromaSubsampling: "411" }),
    ];
    for (const call of bad) {
      let rejected = false;
      try { await call(); } catch { rejected = true; }
      if (!rejected) throw new Error("Invalid input accepted");
    }
    const original = await encode(image);
    const copy = original.slice();
    await Promise.all(Array.from({ length: 100 }, () => encode(image)));
    if (original.some((x, i) => x !== copy[i])) throw new Error("Output was overwritten");
    const differs = (a, b) => a.length !== b.length || a.some((x, i) => x !== b[i]);
    const aqOn = await encode(image, { adaptiveQuantization: true });
    const aqOff = await encode(image, { adaptiveQuantization: false });
    const optOn = await encode(image, { progressive: false, optimizeCoding: true });
    const optOff = await encode(image, { progressive: false, optimizeCoding: false });
    for (const distance of [0, 25]) {
      const bytes = await encode(image, { distance });
      const bitmap = await createImageBitmap(new Blob([bytes]));
      bitmap.close();
    }
    const large = await encode({ width: 2048, height: 1536, data: new Uint8Array(2048 * 1536 * 4).fill(127) });
    const bitmap = await createImageBitmap(new Blob([large]));
    const largeSize = [bitmap.width, bitmap.height];
    bitmap.close();
    await encode(image);
    return { aq: differs(aqOn, aqOff), optimize: differs(optOn, optOff), largeSize };
  });
  assert.equal(result.aq, true);
  assert.equal(result.optimize, true);
  assert.deepEqual(result.largeSize, [2048, 1536]);
  await page.close();
});

test("failed WASM download can be retried", async () => {
  const page = await newPage();
  await page.route("**/jpegli.wasm", route => route.abort());
  const failed = await page.evaluate(async () => {
    const { encode } = await import("/dist/index.js");
    try { await encode({ width: 1, height: 1, data: new Uint8Array(4) }); return false; }
    catch { return true; }
  });
  assert.equal(failed, true);
  await page.unroute("**/jpegli.wasm");
  const signature = await page.evaluate(async () => {
    const { encode } = await import("/dist/index.js");
    const output = await encode({ width: 1, height: 1, data: new Uint8Array(4) });
    return [...output.slice(0, 2)];
  });
  assert.deepEqual(signature, [255, 216]);
  await page.close();
});

test("encodes inside a real dedicated worker", async () => {
  const page = await newPage();
  const result = await page.evaluate(async () => {
    const width = 48;
    const height = 32;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let index = 0; index < pixels.length; index += 4) {
      pixels[index] = index & 255;
      pixels[index + 1] = (index * 3) & 255;
      pixels[index + 2] = (index * 7) & 255;
      pixels[index + 3] = 255;
    }
    const worker = new Worker("/test/worker-entry.mjs", { type: "module" });
    const response = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = ({ message }) => reject(new Error(message));
      worker.postMessage({ width, height, pixels: pixels.buffer }, [pixels.buffer]);
    });
    worker.terminate();
    return response;
  });
  await page.close();

  assert.equal(result.ok, true, result.message);
  assert.ok(result.length > 100);
  assert.deepEqual([result.first, result.second], [0xff, 0xd8]);
});

test("streaming buffers stay private until completion and invalid row order recovers", async () => {
  const page = await newPage();
  try {
    const actual = await page.evaluate(async () => {
      const { default: factory } = await import("/dist/jpegli.js");
      const mod = await factory();
      const ptr = mod._malloc(17 * 11 * 4);
      mod.HEAPU8.fill(91, ptr, ptr + 17 * 11 * 4);
      const send = (y, n) => mod._jpegli_wasm_encode_rows(ptr, 17, 11, 1, 0, 1, 1, 1, y, n);
      const output = () => [!!mod._jpegli_wasm_output_data(), !!mod._jpegli_wasm_output_size()];
      try {
        const results = [send(0, 5), output(), send(6, 5), output(),
          send(0, 5), output(), send(5, 6), output()];
        mod._jpegli_wasm_release_output();
        results.push(output());
        return results;
      } finally {
        mod._jpegli_wasm_release_output();
        mod._free(ptr);
      }
    });
    const empty = [false, false];
    assert.deepEqual(actual, [0,empty,1,empty,0,empty,0,[true,true],empty]);
  } finally { await page.close(); }
});

test("single reads of input properties, shared input snapshot and detached buffer recovery", async () => {
  const page = await newPage();
  try {
    await page.route("**/test/index.html", async route => {
      const response = await route.fetch();
      await route.fulfill({response, headers:{ ...response.headers(),
        "Cross-Origin-Opener-Policy":"same-origin", "Cross-Origin-Embedder-Policy":"require-corp" }});
    });
    await page.goto(origin + "/test/index.html");
    const result = await page.evaluate(async () => {
      const { encode } = await import("/dist/index.js");
      const width = 317, height = 225;
      const data = new Uint8ClampedArray(new SharedArrayBuffer(width * height * 4 + 7), 7);
      for (let i = 0; i < data.length; ++i) data[i] = (i * 23) & 255;
      const image = { data, width, height, colorSpace: "srgb" };
      const reference = { ...image, data: new Uint8Array(data) };
      const opts = { progressive: true, adaptiveQuantization: true, optimizeCoding: true };
      function once(o) {
        const seen = new Set();
        return new Proxy(o,{get(target,k) {
          if (seen.has(k)) throw Error("Repeated property: "+k);
          seen.add(k);
          return target[k];
        }});
      }
      const pending = encode(once(image), once(opts));
      data.fill(0);
      opts.progressive = false;
      const snapshot = await pending;
      const good = await encode(reference);
      const detached = {...reference, data:reference.data.slice()};
      const promise = encode(detached);
      structuredClone(detached.data, {transfer:[detached.data.buffer]});
      const rejected = await promise.then(() => false, e => e instanceof RangeError);
      const after = await encode(reference);
      return {rejected, equal:[snapshot, after].every(buf =>
        buf.length === good.length && buf.every((b,i) => b === good[i]))};
    });
    assert.deepEqual(result, {rejected:true, equal:true});
  } finally { await page.close(); }
});
