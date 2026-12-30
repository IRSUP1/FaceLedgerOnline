// JNI for com.faceledger.app.FaceNative (see FaceEngine.java). Pictures are Android Bitmaps (RGBA 8888)
// turned into BGR, exactly as OpenCV's Utils.bitmapToMat + cvtColor(RGBA2BGR) did before.
#include <jni.h>
#include <android/bitmap.h>
#include <opencv2/imgproc.hpp>
#include "flface_core.hpp"

static std::string lastError;

extern "C" {

JNIEXPORT jboolean JNICALL Java_com_faceledger_app_FaceNative_nInit(JNIEnv* env, jclass, jstring jy, jstring js) {
    const char* y = env->GetStringUTFChars(jy, nullptr);
    const char* s = env->GetStringUTFChars(js, nullptr);
    std::string err;
    bool ok = flface::init(y, s, err);
    env->ReleaseStringUTFChars(jy, y);
    env->ReleaseStringUTFChars(js, s);
    lastError = ok ? "" : err;
    return ok ? JNI_TRUE : JNI_FALSE;
}

JNIEXPORT void JNICALL Java_com_faceledger_app_FaceNative_nRelease(JNIEnv*, jclass) { flface::release(); }

JNIEXPORT jstring JNICALL Java_com_faceledger_app_FaceNative_nError(JNIEnv* env, jclass) {
    return env->NewStringUTF(lastError.c_str());
}

/** A Bitmap → a BGR picture kept in native memory (free it with nFree). 0 = failed. */
JNIEXPORT jlong JNICALL Java_com_faceledger_app_FaceNative_nImage(JNIEnv* env, jclass, jobject bitmap) {
    AndroidBitmapInfo info;
    void* px = nullptr;
    if (AndroidBitmap_getInfo(env, bitmap, &info) < 0 || info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return 0;
    if (AndroidBitmap_lockPixels(env, bitmap, &px) < 0 || !px) return 0;
    cv::Mat* bgr = nullptr;
    try {
        cv::Mat rgba((int)info.height, (int)info.width, CV_8UC4, px, info.stride);
        bgr = new cv::Mat();
        cv::cvtColor(rgba, *bgr, cv::COLOR_RGBA2BGR);
    } catch (...) { delete bgr; bgr = nullptr; }
    AndroidBitmap_unlockPixels(env, bitmap);
    return (jlong)(intptr_t)bgr;
}

JNIEXPORT void JNICALL Java_com_faceledger_app_FaceNative_nFree(JNIEnv*, jclass, jlong h) {
    delete (cv::Mat*)(intptr_t)h;
}

JNIEXPORT jint JNICALL Java_com_faceledger_app_FaceNative_nWidth(JNIEnv*, jclass, jlong h) { return h ? ((cv::Mat*)(intptr_t)h)->cols : 0; }
JNIEXPORT jint JNICALL Java_com_faceledger_app_FaceNative_nHeight(JNIEnv*, jclass, jlong h) { return h ? ((cv::Mat*)(intptr_t)h)->rows : 0; }

/** Faces: 15 numbers each (x, y, w, h, 10 landmark numbers, score). roi: null or {x, y, w, h}. */
JNIEXPORT jfloatArray JNICALL Java_com_faceledger_app_FaceNative_nDetect(JNIEnv* env, jclass, jlong h, jintArray jroi, jint detectWidth, jfloat score) {
    if (!h) return env->NewFloatArray(0);
    int r[4] = {0, 0, 0, 0};
    if (jroi && env->GetArrayLength(jroi) >= 4) env->GetIntArrayRegion(jroi, 0, 4, r);
    std::vector<float> v;
    try { v = flface::detect(*(cv::Mat*)(intptr_t)h, r[0], r[1], r[2], r[3], detectWidth, score); }
    catch (const std::exception& e) { lastError = e.what(); return nullptr; }
    jfloatArray out = env->NewFloatArray((jsize)v.size());
    if (!v.empty()) env->SetFloatArrayRegion(out, 0, (jsize)v.size(), v.data());
    return out;
}

/** The face code for one face (15 numbers as above): 128 numbers. */
JNIEXPORT jfloatArray JNICALL Java_com_faceledger_app_FaceNative_nFeature(JNIEnv* env, jclass, jlong h, jfloatArray jrow) {
    if (!h || !jrow || env->GetArrayLength(jrow) < 15) return nullptr;
    float row[15];
    env->GetFloatArrayRegion(jrow, 0, 15, row);
    std::vector<float> v;
    try { v = flface::feature(*(cv::Mat*)(intptr_t)h, row); }
    catch (const std::exception& e) { lastError = e.what(); return nullptr; }
    jfloatArray out = env->NewFloatArray((jsize)v.size());
    if (!v.empty()) env->SetFloatArrayRegion(out, 0, (jsize)v.size(), v.data());
    return out;
}

}
