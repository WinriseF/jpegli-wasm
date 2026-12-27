# Third-party notices

The distributed WebAssembly binary contains code from these projects:

- **JPEGli**, pinned to commit `c7d342c25d3587ac0110c915989ad94f414b6c8d`,
  with local changes in `native/jpegli.patch`, copyright the JPEG XL Project Authors, under its BSD 3-Clause license and
  additional patent grant. See `licenses/JPEGLI-LICENSE` and
  `licenses/JPEGLI-PATENTS`.
- **Highway**, at the submodule revision selected by that JPEGli commit,
  copyright Google LLC, offered under Apache License 2.0 or BSD 3-Clause. See
  `licenses/HIGHWAY-LICENSE`.
- **libjpeg-turbo headers**, at the submodule revision selected by that JPEGli
  commit. See `licenses/LIBJPEG-TURBO-LICENSE.md` and `licenses/README.ijg`.
  This software is based in part on the work of the Independent JPEG Group.
- **Emscripten-generated runtime support**, produced with Emscripten 4.0.10.
  Emscripten is distributed under the MIT license and the University of
  Illinois/NCSA Open Source License. See `licenses/EMSCRIPTEN-LICENSE`.

All license files are copied verbatim from the pinned build inputs by the
reproducible Docker build.

The encoder target links JPEGli and Highway, not the skcms CMS or libjpeg-turbo
encoder implementation. libjpeg-turbo supplies API headers only. The skcms
checkout is an upstream configure-time dependency, not linked into this WASM.
