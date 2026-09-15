import { encode } from "@winrisef/jpegli-wasm";

export async function verify(): Promise<string> {
  const pixels = new Uint8ClampedArray(31 * 17 * 4).fill(128);
  const output = await encode(new ImageData(pixels, 31, 17), { chromaSubsampling: "420" });
  // This is also the published README's TypeScript Blob example.
  const blob = new Blob([output], { type: "image/jpeg" });
  const bitmap = await createImageBitmap(blob);
  if (bitmap.width !== 31 || bitmap.height !== 17) throw new Error("Bad JPEG dimensions");
  bitmap.close();
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  try {
    const result = await new Promise<number>((resolve, reject) => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = event => reject(new Error(event.message));
      worker.postMessage(pixels.buffer, [pixels.buffer]);
    });
    if (result !== 0xffd8) throw new Error("Worker did not encode JPEG");
  } finally {
    worker.terminate();
  }
  return "PASS: browser + worker + Blob";
}
