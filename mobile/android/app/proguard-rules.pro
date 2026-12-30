# FaceLedger Online: R8 keep rules (release build). Libraries bring their own rules too (Capacitor keeps
# every plugin and its @PluginMethod methods; ML Kit, Play services, CameraX, Media3 and WorkManager ship
# consumer rules). These cover what is reached from outside Java: the page (WebView), JNI and the manifest.

# our plugins and everything they call by name from the page (methods are called by their names)
-keep class com.faceledger.app.** extends com.getcapacitor.Plugin { *; }
# native face engine: libflface.so calls in by these exact class and method names
-keep class com.faceledger.app.FaceNative { native <methods>; }
# WebView bridges
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# WorkManager creates the nightly online-backup worker by class name
-keep class com.faceledger.app.CloudWorker { <init>(android.content.Context, androidx.work.WorkerParameters); }
# keep line numbers in crash reports, hide source file names
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile
# Google sign-in (play-services-auth) and the Tasks API: their own rules + no warnings for optional parts
-dontwarn com.google.android.gms.**
-dontwarn org.checkerframework.**
-dontwarn javax.annotation.**
-dontwarn com.google.errorprone.annotations.**
# Play services module downloads (barcode scanner, English text reader) and the Tasks API: small, and
# the phone checks (androidTest) wait on them with calls the app itself does not make
-keep class com.google.android.gms.common.moduleinstall.** { *; }
-keep class com.google.android.gms.tasks.Tasks { *; }
# b134: our own crash notes say "class and line": our classes keep their names and their code as written
-keep,allowshrinking class com.faceledger.app.** { *; }
-keep class com.faceledger.app.BakiReminders { *; }
# b135: FaceIdleTest looks at what is loaded
-keep class com.faceledger.app.FaceEngine { *; }
-keep interface com.faceledger.app.FaceEngine$Done { *; }
