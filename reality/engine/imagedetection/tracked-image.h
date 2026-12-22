// Copyright (c) 2019 8th Wall, Inc.
// Original Author: Scott Pollack (scott@8thwall.com)

#pragma once

#include "c8/hmatrix.h"
#include "c8/pixels/image-roi.h"

namespace c8 {

struct TrackedImage {
  // A target is shown once it has been tracked for more than this many contiguous frames.
  static constexpr int32_t SHOW_AFTER_TRACKED_FRAMES = 3;
  // A shown target stays shown until it has been missed for this many contiguous frames.
  static constexpr int32_t HIDE_AFTER_MISSED_FRAMES = 3;

  enum class Status {
    UNKNOWN_STATUS = 0,
    NOT_FOUND = 1,
    LOCATED = 2,
    TRACKED = 3,
  };

  Status status = Status::UNKNOWN_STATUS;
  int index = -1;
  String name;
  HMatrix pose = HMatrixGen::i();       // pose relative to camera
  HMatrix worldPose = HMatrixGen::i();  // pose from tam
  float scale = 1.0f;
  int32_t lastSeen = -1;
  int32_t firstSeen = 0;
  c8_PixelPinholeCameraModel targetK;
  c8_PixelPinholeCameraModel camK;

  // Whether the target should be reported to the app. Unlike firstSeen, which starts over on every
  // missed frame, this holds through a short tracking loss.
  bool shown = false;

  // Debug
  HVector3 unfilteredPosition_;
  Quaternion unfilteredRotation_;

  bool isUsable() const { return static_cast<int>(status) > 1; }
  bool isLocated() const { return status == Status::LOCATED; }
  bool isTracked() const { return status == Status::TRACKED; }
  bool everSeen() const { return lastSeen >= 0; }

  // Whether a target with these counters should be shown, given whether it was on the last frame.
  static bool shouldShow(bool wasShown, int32_t lastSeen, int32_t firstSeen) {
    if (firstSeen > SHOW_AFTER_TRACKED_FRAMES) {
      return true;
    }
    return wasShown && lastSeen >= 0 && lastSeen < HIDE_AFTER_MISSED_FRAMES;
  }
};

struct LocatedImage {
  HMatrix pose = HMatrixGen::i();
  float width = 0.0f;
  float height = 0.0f;
  ImageRoi roi;
  // For debugging.
  TrackedImage targetSpace;
};

}  // namespace c8
