# libflface.so: the phone app's face engine (YuNet + SFace) on a small static OpenCV (core, imgproc, dnn).
# Only what the engine calls is kept: sections nobody uses are dropped and its own symbols are hidden.
cmake_minimum_required(VERSION 3.18)
project(flface CXX)

set(OPENCV_SLIM "${CMAKE_CURRENT_SOURCE_DIR}/opencv-slim/${ANDROID_ABI}")
if(NOT EXISTS "${OPENCV_SLIM}")
  message(FATAL_ERROR "Small OpenCV for ${ANDROID_ABI} missing: run mobile/native/build-opencv.sh")
endif()
# the static libraries it installed (OpenCV's own CMake config also names third-party parts this small
# build does not have, so the libraries are listed directly; the linker keeps only what is used)
set(OpenCV_INCLUDE_DIRS "${OPENCV_SLIM}/sdk/native/jni/include")
file(GLOB CV_MODULES "${OPENCV_SLIM}/sdk/native/staticlibs/${ANDROID_ABI}/*.a")
file(GLOB CV_3RDPARTY "${OPENCV_SLIM}/sdk/native/3rdparty/libs/${ANDROID_ABI}/*.a")
if(NOT CV_MODULES)
  message(FATAL_ERROR "no OpenCV libraries in ${OPENCV_SLIM}/sdk/native/staticlibs/${ANDROID_ABI}")
endif()
message(STATUS "OpenCV: ${CV_MODULES} ${CV_3RDPARTY}")
set(OpenCV_LIBS -Wl,--start-group ${CV_MODULES} ${CV_3RDPARTY} -Wl,--end-group)

add_library(flface SHARED src/flface_jni.cpp src/flface_core.cpp src/face_detect.cpp src/face_recognize.cpp)
target_include_directories(flface PRIVATE src ${OpenCV_INCLUDE_DIRS})
target_compile_options(flface PRIVATE -Os -ffunction-sections -fdata-sections -fvisibility=hidden -fvisibility-inlines-hidden -flto=thin)
target_link_options(flface PRIVATE -flto=thin -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,--icf=all -Wl,-z,max-page-size=16384)
target_link_libraries(flface PRIVATE ${OpenCV_LIBS} jnigraphics log z android)
