#!/usr/bin/env bash
# A small OpenCV for the phone app's face engine: only core, imgproc and dnn (what YuNet + SFace need),
# static, size-optimised (-Os, link-time optimisation, unused code dropped when libflface.so is linked).
# Built for both 64-bit (arm64-v8a) and 32-bit (armeabi-v7a) phones. Replaces the full OpenCV library
# (36 MB of native code for the two) that b042 and earlier shipped.
#
#   NDK=<android ndk dir> bash mobile/native/build-opencv.sh   -> mobile/native/opencv-slim/<abi>/
#
# The same NDK must build the app (link-time optimised objects are read by that NDK's compiler only).
set -euo pipefail
VER=4.10.0
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/opencv-slim"
NDK="${NDK:-${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-}}}"
[ -d "$NDK" ] || { echo "set NDK to the Android NDK folder"; exit 1; }
SRC="${OPENCV_SRC:-$HERE/.opencv-$VER}"
if [ ! -f "$SRC/CMakeLists.txt" ]; then
  mkdir -p "$SRC"
  curl -fsSL "https://github.com/opencv/opencv/archive/refs/tags/$VER.tar.gz" | tar xz --strip-components=1 -C "$SRC"
fi
FLAGS="-Os -ffunction-sections -fdata-sections -fvisibility=hidden -fvisibility-inlines-hidden -flto=thin"
for ABI in ${ABIS:-arm64-v8a armeabi-v7a}; do
  B="$HERE/.build-$ABI"
  rm -rf "$B" "$OUT/$ABI"
  cmake -G Ninja -S "$SRC" -B "$B" \
    -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" -DANDROID_ABI="$ABI" -DANDROID_PLATFORM=android-22 \
    -DANDROID_STL=c++_static -DANDROID_ARM_NEON=ON -DCMAKE_BUILD_TYPE=MinSizeRel \
    -DCMAKE_C_FLAGS_MINSIZEREL="$FLAGS -DNDEBUG" -DCMAKE_CXX_FLAGS_MINSIZEREL="$FLAGS -DNDEBUG" \
    -DBUILD_LIST=core,imgproc,dnn -DBUILD_SHARED_LIBS=OFF -DBUILD_TESTS=OFF -DBUILD_PERF_TESTS=OFF -DBUILD_EXAMPLES=OFF \
    -DBUILD_opencv_apps=OFF -DBUILD_JAVA=OFF -DBUILD_ANDROID_PROJECTS=OFF -DBUILD_ANDROID_EXAMPLES=OFF -DBUILD_ANDROID_SERVICE=OFF \
    -DBUILD_DOCS=OFF -DBUILD_PROTOBUF=ON -DWITH_PROTOBUF=ON -DBUILD_ZLIB=ON \
    -DWITH_OPENCL=OFF -DOPENCV_DNN_OPENCL=OFF -DWITH_IPP=OFF -DWITH_ITT=OFF -DWITH_EIGEN=OFF -DWITH_LAPACK=OFF \
    -DWITH_OPENMP=OFF -DWITH_TBB=OFF -DWITH_KLEIDICV=OFF -DWITH_VULKAN=OFF -DWITH_CUDA=OFF -DWITH_ADE=OFF \
    -DWITH_FFMPEG=OFF -DWITH_GSTREAMER=OFF -DWITH_ANDROID_MEDIANDK=OFF -DWITH_ANDROID_NATIVE_CAMERA=OFF \
    -DOPENCV_GENERATE_PKGCONFIG=OFF -DCMAKE_INSTALL_PREFIX="$OUT/$ABI" > "$B.log" 2>&1 || { tail -60 "$B.log"; exit 1; }
  grep -E "To be built" "$B.log" || true
  cmake --build "$B" --target install -j"$(nproc)" > "$B-build.log" 2>&1 || { tail -80 "$B-build.log"; exit 1; }
  rm -rf "$B"
  echo "$ABI: $(du -sh "$OUT/$ABI" | cut -f1)"
done
echo "$VER $(basename "$NDK")" > "$OUT/VERSION"
