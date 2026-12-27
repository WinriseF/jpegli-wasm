// Copyright 2026 winrisef
// SPDX-License-Identifier: MIT

#ifndef WINRISEF_JPEGLI_WASM_WRAPPER_H_
#define WINRISEF_JPEGLI_WASM_WRAPPER_H_

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// chroma_subsampling: 0=4:4:4, 1=4:2:2, 2=4:2:0, 3=4:4:0.
// Returns 0 on success, 1 for invalid input, or 2 for a JPEGli error.
int jpegli_wasm_encode(const uint8_t* rgba, uint32_t width, uint32_t height,
                       float distance, int chroma_subsampling, int progressive,
                       int adaptive_quantization, int optimize_coding);

// Internal synchronous streaming API. Pass consecutive whole rows.
int jpegli_wasm_encode_rows(const uint8_t* rgba, uint32_t width, uint32_t height,
                            float distance, int chroma_subsampling,
                            int progressive, int adaptive_quantization,
                            int optimize_coding, uint32_t first,
                            uint32_t count);

const uint8_t* jpegli_wasm_output_data(void);
size_t jpegli_wasm_output_size(void);
const char* jpegli_wasm_error(void);
void jpegli_wasm_release_output(void);
size_t jpegli_wasm_memory_used(void);

#ifdef __cplusplus
}  // extern "C"
#endif

#endif  // WINRISEF_JPEGLI_WASM_WRAPPER_H_
