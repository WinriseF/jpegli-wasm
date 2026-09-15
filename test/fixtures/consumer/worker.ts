import { encode } from "@winrisef/jpegli-wasm";
self.onmessage = async ({ data }) => {
  const output = await encode({ width: 31, height: 17, data: new Uint8Array(data) });
  self.postMessage((output[0] << 8) | output[1]);
};
