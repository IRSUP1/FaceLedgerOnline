# libflface.so: the phone app's face engine (YuNet + SFace) on a small static OpenCV (core, imgproc, dnn).
# Only what the engine calls is kept: sections nobody uses are dropped and its own symbols are hidden.
cmake_minimum_required(VERSION 3.18)
project(flface CXX)

set(OPENCV_SLIM "${CMAKE_CURRENT_SOURCE_DIR}/opencv-slim/${ANDROID_ABI}")
if(NOT EXISTS "${OPENCV_SLIM}")
  message(FATAL_ERROR "Small OpenCV for ${ANDROID_ABI} missing: run mobile/native/build-opencv.sh")
endif()
set(OpenCV_DIR "${OPENCV_SLIM}/sdk/native/jni")
set(OpenCV_STATIC ON)
find_package(OpenCV REQUIRED COMPONENTS opencv_core opencv_imgproc opencv_dnn)

add_library(flface SHARED src/flface_jni.cpp src/flface_core.cpp src/face_detect.cpp src/face_recognize.cpp)
target_include_directories(flface PRIVATE src ${OpenCV_INCLUDE_DIRS})
target_compile_options(flface PRIVATE -Os -ffunction-sections -fdata-sections -fvisibility=hidden -fvisibility-inlines-hidden -flto=thin)
target_link_options(flface PRIVATE -flto=thin -Wl,--gc-sections -Wl,--exclude-libs,ALL -Wl,--icf=all -Wl,-z,max-page-size=16384)
target_link_libraries(flface PRIVATE ${OpenCV_LIBS} jnigraphics log)
