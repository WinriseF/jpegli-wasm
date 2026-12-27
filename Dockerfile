# syntax=docker/dockerfile:1.7@sha256:a57df69d0ea827fb7266491f2813635de6f17269be881f696fbfdf2d83dda33e
FROM --platform=linux/amd64 emscripten/emsdk:4.0.10@sha256:90b757eb11fa9a0e3ce4d2d9f76d932a56018e4accc37b5a28b2783751e60eb7 AS build

ENV JPEGLI_COMMIT=c7d342c25d3587ac0110c915989ad94f414b6c8d
ENV SOURCE_DATE_EPOCH=1795014106

RUN git clone --filter=blob:none --no-checkout https://github.com/google/jpegli.git /opt/jpegli \
    && git -C /opt/jpegli checkout --detach "${JPEGLI_COMMIT}" \
    && test "$(git -C /opt/jpegli rev-parse HEAD)" = "${JPEGLI_COMMIT}" \
    && git -C /opt/jpegli submodule update --init --depth 1 \
       third_party/highway third_party/libjpeg-turbo third_party/skcms

COPY native /src/native
RUN git -C /opt/jpegli apply /src/native/jpegli.patch

RUN emcmake cmake -S /src/native -B /build \
      -DCMAKE_BUILD_TYPE=Release \
    && cmake --build /build --target jpegli_wasm --parallel "$(nproc)"

FROM scratch AS artifacts
COPY --from=build /build/jpegli.js /dist/jpegli.js
COPY --from=build /build/jpegli.wasm /dist/jpegli.wasm
COPY --from=build /opt/jpegli/LICENSE /licenses/JPEGLI-LICENSE
COPY --from=build /opt/jpegli/PATENTS /licenses/JPEGLI-PATENTS
COPY --from=build /opt/jpegli/third_party/highway/LICENSE /licenses/HIGHWAY-LICENSE
COPY --from=build /opt/jpegli/third_party/libjpeg-turbo/LICENSE.md /licenses/LIBJPEG-TURBO-LICENSE.md
COPY --from=build /opt/jpegli/third_party/libjpeg-turbo/README.ijg /licenses/README.ijg
COPY --from=build /emsdk/upstream/emscripten/LICENSE /licenses/EMSCRIPTEN-LICENSE
