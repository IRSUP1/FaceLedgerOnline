#include "flface_core.hpp"
#include "flface_face.hpp"
#include <opencv2/imgproc.hpp>
#include <algorithm>
#include <cmath>
#include <mutex>

namespace flface {
static cv::Ptr<cv::FaceDetectorYN> det;
static cv::Ptr<cv::FaceRecognizerSF> rec;
static std::mutex mu;

bool init(const std::string& yunet, const std::string& sface, std::string& error) {
    std::lock_guard<std::mutex> g(mu);
    try {
        det = cv::FaceDetectorYN::create(yunet, "", cv::Size(640, 360), 0.6f, 0.3f, 50);
        rec = cv::FaceRecognizerSF::create(sface, "");
        // the first run of each model sets itself up (slow): do it now, not on the first customer
        cv::Mat warm = cv::Mat::zeros(360, 640, CV_8UC3), out, al = cv::Mat::zeros(112, 112, CV_8UC3), ft;
        det->setInputSize(cv::Size(640, 360));
        det->detect(warm, out);
        rec->feature(al, ft);
        return true;
    } catch (const std::exception& e) {
        error = e.what(); det.release(); rec.release();
        return false;
    }
}

bool ready() { return !det.empty() && !rec.empty(); }

void release() {
    std::lock_guard<std::mutex> g(mu);
    det.release(); rec.release();
}

std::vector<float> detect(const cv::Mat& bgr, int rx, int ry, int rw, int rh, int detectWidth, float score) {
    std::lock_guard<std::mutex> g(mu);
    std::vector<float> outv;
    if (!ready() || bgr.empty()) return outv;
    const int W = bgr.cols, H = bgr.rows;
    int ox = 0, oy = 0;
    cv::Mat area = bgr;
    if (rw > 0 && rh > 0) { // the watch zone only
        ox = std::max(0, std::min(W - 2, rx)); oy = std::max(0, std::min(H - 2, ry));
        const int w = std::max(2, std::min(W - ox, rw)), h = std::max(2, std::min(H - oy, rh));
        area = bgr(cv::Rect(ox, oy, w, h));
    }
    const float s = std::min(1.f, detectWidth / (float)area.cols);
    cv::Mat in = area, small;
    if (s < 1.f) {
        cv::resize(area, small, cv::Size((int)std::lround(area.cols * s), (int)std::lround(area.rows * s)), 0, 0, cv::INTER_AREA);
        in = small;
    }
    cv::Mat faces;
    det->setInputSize(in.size());
    det->setScoreThreshold(score);
    det->detect(in, faces);
    for (int i = 0; i < faces.rows; i++) {
        const float* f = faces.ptr<float>(i);
        for (int k = 0; k < 14; k++) outv.push_back(f[k] / s + (k % 2 == 0 ? ox : oy)); // back to the full picture
        outv.push_back(f[14]);
    }
    return outv;
}

std::vector<float> feature(const cv::Mat& bgr, const float row[15]) {
    std::lock_guard<std::mutex> g(mu);
    std::vector<float> v;
    if (!ready() || bgr.empty()) return v;
    cv::Mat r(1, 15, CV_32F), aligned, feat;
    for (int k = 0; k < 15; k++) r.at<float>(0, k) = row[k];
    rec->alignCrop(bgr, r, aligned);
    rec->feature(aligned, feat);
    v.assign(feat.ptr<float>(0), feat.ptr<float>(0) + feat.total());
    return v;
}
}
