// Copyright 2026 winrisef
// SPDX-License-Identifier: MIT

#include <algorithm>
#include <csetjmp>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <malloc.h>

#include "lib/jpegli/encode.h"
#include "wrapper.h"

namespace {

struct ErrorManager {
  jpeg_error_mgr base;
  std::jmp_buf jump_buffer;
};

// The public call does not yield during compression. One module owns one
// synchronous session, including its error manager and the result buffer.
jpeg_compress_struct cinfo = {};
ErrorManager error = {};
unsigned char* output_data = nullptr;
unsigned long output_size = 0;  // JPEGli's API uses unsigned long.
char error_message[JMSG_LENGTH_MAX] = {};

void SetError(const char* message) {
  std::snprintf(error_message, sizeof(error_message), "%s", message);
}

[[noreturn]] void OnJpegliError(j_common_ptr cinfo) {
  auto* error = reinterpret_cast<ErrorManager*>(cinfo->err);
  (*cinfo->err->format_message)(cinfo, error_message);
  std::longjmp(error->jump_buffer, 1);
}

void ReleaseOutput() {
  if (cinfo.mem != nullptr) jpegli_destroy_compress(&cinfo);
  std::free(output_data);
  output_data = nullptr;
  output_size = 0;
}

bool SetSamplingFactors(j_compress_ptr cinfo, int chroma_subsampling) {
  int horizontal = 1;
  int vertical = 1;
  switch (chroma_subsampling) {
    case 0:  // 4:4:4
      break;
    case 1:  // 4:2:2
      horizontal = 2;
      break;
    case 2:  // 4:2:0
      horizontal = 2;
      vertical = 2;
      break;
    case 3:  // 4:4:0
      vertical = 2;
      break;
    default:
      return false;
  }

  cinfo->comp_info[0].h_samp_factor = horizontal;
  cinfo->comp_info[0].v_samp_factor = vertical;
  for (int component = 1; component < cinfo->num_components; ++component) {
    cinfo->comp_info[component].h_samp_factor = 1;
    cinfo->comp_info[component].v_samp_factor = 1;
  }
  return true;
}

}  // namespace

extern "C" {

int jpegli_wasm_encode_rows(const uint8_t* rgba, uint32_t width, uint32_t height,
                            float distance, int chroma_subsampling,
                            int progressive, int adaptive_quantization,
                            int optimize_coding, uint32_t first,
                            uint32_t count) {
  if (first == 0) {
    ReleaseOutput();
    error_message[0] = '\0';
  }
  if (count == 0 || first >= height || count > height - first ||
      (first && (!cinfo.mem || width != cinfo.image_width ||
                 height != cinfo.image_height || first != cinfo.next_scanline))) {
    SetError("Invalid scanline range");
    ReleaseOutput();
    return 1;
  }
  if (rgba == nullptr || width == 0 || height == 0) {
    SetError("Input pixels, width, and height are required");
    ReleaseOutput();
    return 1;
  }
  if (!(distance >= 0.0f && distance <= 25.0f)) {
    SetError("distance must be a finite number between 0 and 25");
    ReleaseOutput();
    return 1;
  }
  if (width > 65500 || height > 65500 ||
      static_cast<size_t>(width) >
          std::numeric_limits<size_t>::max() / 4u / height) {
    SetError("Image dimensions are too large");
    ReleaseOutput();
    return 1;
  }

  // setjmp targets are valid only for the duration of one incoming chunk.
  // Keep the mutable encoder off the stack and refresh the target each call.
  if (setjmp(error.jump_buffer) != 0) {
    ReleaseOutput();
    if (!error_message[0]) SetError("JPEGli encoding failed");
    return 2;
  }
  if (first == 0) {
    cinfo = {};
    cinfo.err = jpegli_std_error(&error.base);
    error.base.error_exit = OnJpegliError;
    jpegli_create_compress(&cinfo);
    jpegli_mem_dest(&cinfo, &output_data, &output_size);

    cinfo.image_width = width;
    cinfo.image_height = height;
    cinfo.input_components = 4;
    cinfo.in_color_space = JCS_EXT_RGBA;

    // ImageData is sRGB. CICP transfer characteristic 13 is IEC 61966-2-1.
    jpegli_set_cicp_transfer_function(&cinfo, 13);
    jpegli_set_defaults(&cinfo);
    if (!SetSamplingFactors(&cinfo, chroma_subsampling)) {
      SetError("Unsupported chroma subsampling value");
      ReleaseOutput();
      return 1;
    }

    jpegli_enable_adaptive_quantization(
        &cinfo, adaptive_quantization != 0 ? TRUE : FALSE);
    jpegli_set_distance(&cinfo, distance, TRUE);
    jpegli_set_progressive_level(&cinfo, progressive != 0 ? 2 : 0);
    cinfo.optimize_coding = optimize_coding != 0 ? TRUE : FALSE;

    jpegli_start_compress(&cinfo, TRUE);
  }

  const size_t stride = static_cast<size_t>(width) * 4u;
  JSAMPROW rows[64];
  for (uint32_t i = 0; i < count;) {
    const uint32_t n = std::min<uint32_t>(64, count - i);
    for (uint32_t j = 0; j < n; ++j) {
      rows[j] = const_cast<JSAMPROW>(rgba + (i + j) * stride);
    }
    if (jpegli_write_scanlines(&cinfo, rows, n) != n) {
      SetError("Unexpected suspension in memory output");
      ReleaseOutput();
      return 2;
    }
    i += n;
  }
  if (cinfo.next_scanline == height) {
    jpegli_finish_compress(&cinfo);
    jpegli_destroy_compress(&cinfo);
  }
  return 0;
}

int jpegli_wasm_encode(const uint8_t* rgba, uint32_t width, uint32_t height,
                       float distance, int chroma_subsampling, int progressive,
                       int adaptive_quantization, int optimize_coding) {
  return jpegli_wasm_encode_rows(rgba, width, height, distance, chroma_subsampling,
                                progressive, adaptive_quantization,
                                optimize_coding, 0, height);
}

// mem_dest publishes its capacity before the final scan. Never expose a
// partially initialized destination to the streaming client.
const uint8_t* jpegli_wasm_output_data() {
  return cinfo.mem == nullptr ? output_data : nullptr;
}

size_t jpegli_wasm_output_size() {
  return cinfo.mem == nullptr ? static_cast<size_t>(output_size) : 0;
}

const char* jpegli_wasm_error() { return error_message; }

void jpegli_wasm_release_output() { ReleaseOutput(); }

// Internal diagnostic; not part of the public TypeScript API.
size_t jpegli_wasm_memory_used() { return mallinfo().uordblks; }

}  // extern "C"
