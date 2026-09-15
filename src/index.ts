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
  modulePromise ??= createJpegliModule();
  return modulePromise;
}

function readCString(heap: Uint8Array, pointer: number): string {
  let end = pointer;
  while (heap[end] !== 0) end += 1;
  return new TextDecoder().decode(heap.subarray(pointer, end));
}

function validateImageData(imageData: ImageDataLike): number {
  if (imageData == null || typeof imageData !== "object") {
    throw new TypeError("imageData must be an ImageData-compatible object");
  }
  const { width, height, data } = imageData;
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
  if (!Number.isSafeInteger(expectedLength) || expectedLength > 0x7fffffff || data.byteLength !== expectedLength) {
    throw new RangeError("imageData.data must contain exactly width * height * 4 RGBA bytes");
  }
  if (imageData.colorSpace !== undefined && imageData.colorSpace !== "srgb") {
    throw new RangeError("Only sRGB ImageData is supported");
  }
  return expectedLength;
}

/** Encode sRGB RGBA pixels as a JPEG using JPEGli. */
export async function encode(
  imageData: ImageDataLike,
  options: EncodeOptions = {},
): Promise<Uint8Array> {
  const inputLength = validateImageData(imageData);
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

  const module = await getModule();
  const inputPointer = module._malloc(inputLength);
  if (inputPointer === 0) throw new Error("Unable to allocate WASM input memory");

  try {
    module.HEAPU8.set(imageData.data, inputPointer);
    const status = module._jpegli_wasm_encode(
      inputPointer,
      imageData.width,
      imageData.height,
      distance,
      SAMPLING_VALUES[chromaSubsampling],
      (options.progressive ?? true) ? 1 : 0,
      (options.adaptiveQuantization ?? true) ? 1 : 0,
      (options.optimizeCoding ?? true) ? 1 : 0,
    );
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
