cmake_minimum_required(VERSION 3.21)
project(jpegli_wasm LANGUAGES C CXX)

if(NOT EMSCRIPTEN)
  message(FATAL_ERROR "jpegli-wasm must be compiled with Emscripten")
endif()

set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(BUILD_TESTING OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_FUZZERS OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_DEVTOOLS OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_TOOLS OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_JPEGLI_LIBJPEG OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_DOXYGEN OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_MANPAGES OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_BENCHMARK OFF CACHE BOOL "" FORCE)
set(JPEGLI_BUNDLE_LIBPNG OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_JNI OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_SJPEG OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_OPENEXR OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_SKCMS ON CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_TCMALLOC OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_WASM_THREADS OFF CACHE BOOL "" FORCE)
set(JPEGLI_ENABLE_LTO ON CACHE BOOL "" FORCE)
set(HWY_ENABLE_TESTS OFF CACHE BOOL "" FORCE)
set(HWY_ENABLE_EXAMPLES OFF CACHE BOOL "" FORCE)
set(HWY_ENABLE_CONTRIB OFF CACHE BOOL "" FORCE)

set(JPEGLI_SOURCE_DIR "/opt/jpegli" CACHE PATH "Patched JPEGli source directory")
add_subdirectory("${JPEGLI_SOURCE_DIR}" jpegli-upstream EXCLUDE_FROM_ALL)

add_executable(jpegli_wasm wrapper.cc)
target_compile_features(jpegli_wasm PRIVATE cxx_std_17)
target_compile_options(jpegli_wasm PRIVATE -O3 -flto -msimd128)
target_compile_options(jpegli-static PRIVATE -O3 -flto -msimd128)
target_compile_definitions(jpegli-static PRIVATE JPEGLI_WASM_RGBA_ONLY=1)
target_include_directories(jpegli_wasm PRIVATE
  "${JPEGLI_SOURCE_DIR}"
  "${CMAKE_BINARY_DIR}/jpegli-upstream/lib/include/jpegli"
)
target_link_libraries(jpegli_wasm PRIVATE jpegli-static)

set_target_properties(jpegli_wasm PROPERTIES
  OUTPUT_NAME "jpegli"
  SUFFIX ".js"
)

target_link_options(jpegli_wasm PRIVATE
  -Os
  -flto
  -msimd128
  --no-entry
  "-sMODULARIZE=1"
  "-sEXPORT_ES6=1"
  "-sEXPORT_NAME=createJpegliModule"
  "-sENVIRONMENT=web,worker"
  "-sFILESYSTEM=0"
  "-sALLOW_MEMORY_GROWTH=1"
  "-sINITIAL_MEMORY=16777216"
  "-sMAXIMUM_MEMORY=2147483648"
  "-sMALLOC=emmalloc"
  "-sASSERTIONS=0"
  "-sEXPORTED_FUNCTIONS=['_malloc','_free','_jpegli_wasm_encode','_jpegli_wasm_encode_rows','_jpegli_wasm_output_data','_jpegli_wasm_output_size','_jpegli_wasm_error','_jpegli_wasm_release_output','_jpegli_wasm_memory_used']"
  "-sEXPORTED_RUNTIME_METHODS=['HEAPU8']"
)
