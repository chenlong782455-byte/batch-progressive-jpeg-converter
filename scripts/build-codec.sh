#!/usr/bin/env bash
# Requires Emscripten, CMake and libjpeg-turbo 3.1.2 sources.
set -eu
root=$(pwd); src=${1:?path to libjpeg-turbo-3.1.2}; dir=$root/.cache/jpeg-build
emcmake cmake -S "$src" -B "$dir" -DENABLE_SHARED=OFF -DENABLE_STATIC=ON -DWITH_SIMD=OFF -DWITH_TOOLS=ON -DWITH_TURBOJPEG=OFF -DCMAKE_BUILD_TYPE=Release
cmake --build "$dir" --target jpegtran-static -j4
emcc -O3 $(find "$dir/CMakeFiles/jpegtran-static.dir" -name "*.o") "$dir"/libjpeg.a -sMODULARIZE=1 -sEXPORT_NAME=createJpegtran -sENVIRONMENT=worker -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sALLOW_MEMORY_GROWTH=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain -o public/codec/jpegtran.js
cp "$src"/LICENSE.md public/codec/LICENSE.md; cp "$src"/README.ijg public/codec/README.ijg
