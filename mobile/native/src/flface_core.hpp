// FaceLedger's face engine core: YuNet (find faces) + SFace (face codes), on OpenCV core/imgproc/dnn.
// The same calls, in the same order, as the Java code that used the full OpenCV library before (b042),
// so face codes saved earlier stay valid.
#pragma once
#include <opencv2/core.hpp>
#include <string>
#include <vector>

namespace flface {
// load both models (file paths); false + error text if they cannot be read
bool init(const std::string& yunet, const std::string& sface, std::string& error);
bool ready();
// b135: both models out of memory (init reads them again)
void release();
// faces in a BGR picture: only the roi (x, y, w, h; w <= 0: all), shrunk to detectWidth for finding.
// Each face: 15 numbers (x, y, w, h, 5 landmark points, score), in the full picture's pixels.
std::vector<float> detect(const cv::Mat& bgr, int rx, int ry, int rw, int rh, int detectWidth, float score);
// the face code (128 numbers, not normalised) for one face row (the 15 numbers above)
std::vector<float> feature(const cv::Mat& bgr, const float row[15]);
}
