import createJpegliModule from "./jpegli.js";

export type ChromaSubsampling = "444" | "422" | "420" | "440";

export interface ImageDataLike {
  readonly data: Uint8Array | Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
  readonly colorSpace?: string;
}

export interface EncodeOptions {
  /** Butteraugli target distance. Lower values mean higher quality. */
  readonly distance?: number;
  /** JPEG YCbCr chroma sampling layout. */
  readonly chromaSubsampling?: ChromaSubsampling;
  /** Use JPEGli progressive level 2 when true, or sequential level 0 when false. */
  readonly progressive?: boolean;
  /** Enable JPEGli adaptive quantization. */
  readonly adaptiveQuantization?: boolean;
  /** Optimize Huffman coding tables. */
  readonly optimizeCoding?: boolean;
}

const SAMPLING_VALUES: Record<ChromaSubsampling, number> = {
  "444": 0,
  "422": 1,
  "420": 2,
  "440": 3,
};

let modulePromise: ReturnType<typeof createJpegliModule> | undefined;

function getModule() {
  modulePromise ??= createJpegliModule().catch((error: unknown) => {
    modulePromise = undefined;
    throw error;
  });
  return modulePromise;
}

function readCString(heap: Uint8Array, pointer: number): string {
  let end = pointer;
  while (end < heap.length && heap[end] !== 0) end += 1;
  return new TextDecoder().decode(heap.subarray(pointer, end));
}

function validateImageData(imageData: ImageDataLike) {
  if (imageData == null || typeof imageData !== "object") {
    throw new TypeError("imageData must be an ImageData-compatible object");
  }
  const { width, height, data, colorSpace } = imageData;
  if (!Number.isSafeInteger(width) || width <= 0) {
    throw new RangeError("imageData.width must be a positive integer");
  }
  if (!Number.isSafeInteger(height) || height <= 0) {
    throw new RangeError("imageData.height must be a positive integer");
  }
  if (!(data instanceof Uint8Array || data instanceof Uint8ClampedArray)) {
    throw new TypeError("imageData.data must be a Uint8Array or Uint8ClampedArray");
  }
  const expectedLength = width * height * 4;
  if (width > 65500 || height > 65500) {
    throw new RangeError("JPEG dimensions must not exceed 65500 pixels per side");
  }
  if (!Number.isSafeInteger(expectedLength) || expectedLength > 0x7fffffff || data.byteLength !== expectedLength) {
    throw new RangeError("imageData.data must contain exactly width * height * 4 RGBA bytes");
  }
  if (colorSpace !== undefined && colorSpace !== "srgb") {
    throw new RangeError("Only sRGB ImageData is supported");
  }
  return { width, height, data, inputLength: expectedLength };
}

/** Encode sRGB RGBA pixels as a JPEG using JPEGli. */
export async function encode(
  imageData: ImageDataLike,
  options: EncodeOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const { width, height, data, inputLength } = validateImageData(imageData);
  if (options === null || typeof options !== "object") {
    throw new TypeError("options must be an object");
  }
  // Snapshot option getters before awaiting initialization. Use the values
  // we validated for every row, even if the caller reuses the options object.
  const flags = {
    progressive: options.progressive,
    adaptiveQuantization: options.adaptiveQuantization,
    optimizeCoding: options.optimizeCoding,
  };
  for (const name of ["progressive", "adaptiveQuantization", "optimizeCoding"] as const) {
    if (flags[name] !== undefined && typeof flags[name] !== "boolean") {
      throw new TypeError(`options.${name} must be a boolean`);
    }
  }
  const distance = options.distance ?? 1;
  if (!Number.isFinite(distance) || distance < 0 || distance > 25) {
    throw new RangeError("options.distance must be a finite number between 0 and 25");
  }

  const chromaSubsampling = options.chromaSubsampling ?? "444";
  if (!Object.hasOwn(SAMPLING_VALUES, chromaSubsampling)) {
    throw new RangeError(
      'options.chromaSubsampling must be "444", "422", "420", or "440"',
    );
  }

  // Another worker can mutate shared memory between staged copies. Take
  // one private snapshot. Callers must synchronize writes during this copy.
  const pixels = data.buffer instanceof ArrayBuffer
    ? new Uint8Array(data.buffer, data.byteOffset, inputLength)
    : new Uint8Array(data);
  const module = await getModule();
  if (data.byteLength !== inputLength) {
    throw new RangeError("Input buffer was detached or resized during initialization");
  }
  // Stage whole scanlines instead of retaining a second full image in WASM.
  // All calls below are synchronous. WASM growth may replace HEAPU8, so
  // read it again before each copy.
  const stride = width * 4;
  const rows = Math.min(height, Math.floor(262144 / stride));
  const sampling = SAMPLING_VALUES[chromaSubsampling];
  const progressive = (flags.progressive ?? true) ? 1 : 0;
  const adaptive = (flags.adaptiveQuantization ?? true) ? 1 : 0;
  const optimize = (flags.optimizeCoding ?? true) ? 1 : 0;
  const inputPointer = module._malloc(stride * rows);
  if (inputPointer === 0) throw new Error("Unable to allocate WASM input memory");

  try {
    let status = 0;
    for (let y = 0; y < height; y += rows) {
      const count = Math.min(rows, height - y);
      module.HEAPU8.set(pixels.subarray(y * stride, (y + count) * stride), inputPointer);
      status = module._jpegli_wasm_encode_rows(
        inputPointer, width, height, distance, sampling, progressive, adaptive, optimize, y, count,
      );
      if (status !== 0) break;
    }
    if (status !== 0) {
      const errorPointer = module._jpegli_wasm_error();
      const message = errorPointer === 0
        ? "JPEGli encoding failed"
        : readCString(module.HEAPU8, errorPointer);
      throw new Error(message);
    }

    const outputPointer = module._jpegli_wasm_output_data();
    const outputLength = module._jpegli_wasm_output_size();
    if (outputPointer === 0 || outputLength === 0) {
      throw new Error("JPEGli returned an empty output");
    }
    return module.HEAPU8.slice(outputPointer, outputPointer + outputLength);
  } finally {
    module._jpegli_wasm_release_output();
    module._free(inputPointer);
  }
}
