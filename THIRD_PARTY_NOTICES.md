# Third-party notices

The distributed WebAssembly binary contains code from these projects:

- **JPEGli**, pinned to commit `031a0077f5799a6041004267fc12b956c1f52a20`,
  copyright the JPEG XL Project Authors, under its BSD 3-Clause license and
  additional patent grant. See `licenses/JPEGLI-LICENSE` and
  `licenses/JPEGLI-PATENTS`.
- **Highway**, at the submodule revision selected by that JPEGli commit,
  copyright Google LLC, under Apache License 2.0. See
  `licenses/HIGHWAY-LICENSE`.
- **libjpeg-turbo headers**, at the submodule revision selected by that JPEGli
  commit. See `licenses/LIBJPEG-TURBO-LICENSE.md` for its BSD-style, IJG, and
  zlib license terms.
- **Emscripten-generated runtime support**, produced with Emscripten 4.0.10.
  Emscripten is distributed under the MIT license and the University of
  Illinois/NCSA Open Source License. See `licenses/EMSCRIPTEN-LICENSE`.

All license files are copied verbatim from the pinned build inputs by the
reproducible Docker build.
