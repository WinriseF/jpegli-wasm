interface JpegliEmscriptenModule {
  HEAPU8: Uint8Array<ArrayBuffer>;
  _malloc(size: number): number;
  _free(pointer: number): void;
  _jpegli_wasm_encode_rows(
    rgba: number,
    width: number,
    height: number,
    distance: number,
    chromaSubsampling: number,
    progressive: number,
    adaptiveQuantization: number,
    optimizeCoding: number,
    first: number,
    count: number,
  ): number;
  _jpegli_wasm_output_data(): number;
  _jpegli_wasm_output_size(): number;
  _jpegli_wasm_error(): number;
  _jpegli_wasm_release_output(): void;
}

declare function createJpegliModule(
  options?: Record<string, never>,
): Promise<JpegliEmscriptenModule>;

export default createJpegliModule;
