// Copyright 2026 winrisef
// SPDX-License-Identifier: MIT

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

int jpegli_wasm_encode(const uint8_t* rgba, uint32_t width, uint32_t height,
                       float distance, int chroma_subsampling, int progressive,
                       int adaptive_quantization, int optimize_coding) {
  ReleaseOutput();
  error_message[0] = '\0';

  if (rgba == nullptr || width == 0 || height == 0) {
    SetError("Input pixels, width, and height are required");
    return 1;
  }
  if (!(distance >= 0.0f && distance <= 25.0f)) {
    SetError("distance must be a finite number between 0 and 25");
    return 1;
  }
  if (width > 65500 || height > 65500 ||
      static_cast<size_t>(width) >
          std::numeric_limits<size_t>::max() / 4u / height) {
    SetError("Image dimensions are too large");
    return 1;
  }

  // Keep mutable compressor state off the stack: longjmp makes modified
  // non-volatile automatic objects indeterminate after setjmp.
  auto* compressor = static_cast<jpeg_compress_struct*>(
      std::calloc(1, sizeof(jpeg_compress_struct)));
  if (compressor == nullptr) {
    SetError("Unable to allocate compressor");
    return 2;
  }
  jpeg_compress_struct& cinfo = *compressor;
  ErrorManager error = {};
  cinfo.err = jpegli_std_error(&error.base);
  error.base.error_exit = OnJpegliError;

  if (setjmp(error.jump_buffer) != 0) {
    if (cinfo.mem != nullptr) {
      jpegli_destroy_compress(&cinfo);
    }
    std::free(compressor);
    ReleaseOutput();
    if (error_message[0] == '\0') {
      SetError("JPEGli encoding failed");
    }
    return 2;
  }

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
    jpegli_destroy_compress(&cinfo);
    std::free(compressor);
    ReleaseOutput();
    return 1;
  }

  jpegli_enable_adaptive_quantization(
      &cinfo, adaptive_quantization != 0 ? TRUE : FALSE);
  jpegli_set_distance(&cinfo, distance, TRUE);
  jpegli_set_progressive_level(&cinfo, progressive != 0 ? 2 : 0);
  cinfo.optimize_coding = optimize_coding != 0 ? TRUE : FALSE;

  jpegli_start_compress(&cinfo, TRUE);
  const size_t row_stride = static_cast<size_t>(width) * 4u;
  while (cinfo.next_scanline < cinfo.image_height) {
    JSAMPROW row = const_cast<JSAMPROW>(
        rgba + static_cast<size_t>(cinfo.next_scanline) * row_stride);
    jpegli_write_scanlines(&cinfo, &row, 1);
  }
  jpegli_finish_compress(&cinfo);
  jpegli_destroy_compress(&cinfo);
  std::free(compressor);
  return 0;
}

const uint8_t* jpegli_wasm_output_data() { return output_data; }

size_t jpegli_wasm_output_size() { return static_cast<size_t>(output_size); }

const char* jpegli_wasm_error() { return error_message; }

void jpegli_wasm_release_output() { ReleaseOutput(); }

// Internal diagnostic; not part of the public TypeScript API.
size_t jpegli_wasm_memory_used() { return mallinfo().uordblks; }

}  // extern "C"
