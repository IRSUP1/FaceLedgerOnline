package com.faceledger.app;

import android.graphics.Bitmap;

/**
 * The face engine's native part (libflface.so, mobile/native): YuNet + SFace on a small OpenCV
 * (core, imgproc, dnn) built for 64- and 32-bit ARM phones. Pictures live in native memory as handles.
 */
final class FaceNative {
    static { System.loadLibrary("flface"); }
    private FaceNative() {}
    static native boolean nInit(String yunetPath, String sfacePath);
    static native String nError();
    /** b135: gives the memory of both models back; nInit reads them again. */
    static native void nRelease();
    /** A Bitmap (ARGB_8888) as a BGR picture; 0 if it could not be read. Free it with nFree. */
    static native long nImage(Bitmap bitmap);
    static native void nFree(long image);
    static native int nWidth(long image);
    static native int nHeight(long image);
    /** Faces, 15 numbers each: x, y, w, h, 10 landmark numbers, score. roi: null or {x, y, w, h}. */
    static native float[] nDetect(long image, int[] roi, int detectWidth, float score);
    /** The face code (128 numbers) for one face row as above. */
    static native float[] nFeature(long image, float[] row);
}
