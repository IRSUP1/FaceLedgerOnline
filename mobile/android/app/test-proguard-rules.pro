# the phone checks (androidTest APK only): keep the tests and b042's OpenCV they compare against
-keep class com.faceledger.app.*Test { *; }
-keep class org.opencv.** { *; }
-dontwarn org.opencv.**
-dontwarn javax.lang.model.**
-dontwarn com.google.errorprone.**
