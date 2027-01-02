import AVFoundation
import CoreImage
import ExpoModulesCore
import MediaPipeTasksVision

public class PoseTrackingModule: Module, @unchecked Sendable {
  private let videoQueue = DispatchQueue(label: "sparky.pose.video", qos: .userInitiated)
  // Each analysis has its own number; cancelling or starting moves it on.
  private var latestRun = 0
  private let runLock = NSLock()

  private func nextRun() -> Int {
    runLock.lock()
    defer { runLock.unlock() }
    latestRun += 1
    return latestRun
  }

  private func isCurrent(_ run: Int) -> Bool {
    runLock.lock()
    defer { runLock.unlock() }
    return latestRun == run
  }

  public func definition() -> ModuleDefinition {
    Name("PoseTracking")
    Events("onProgress")

    AsyncFunction("analyzeVideo") { (uri: String, fps: Double, promise: Promise) in
      let run = self.nextRun()
      guard let url = URL(string: uri) else {
        promise.reject("ERR_POSE_VIDEO", "That video cannot be opened.")
        return
      }
      let asset = AVURLAsset(url: url)
      Task {
        do {
          guard try await !asset.loadTracks(withMediaType: .video).isEmpty else {
            throw self.failure("That file has no video.")
          }
          let seconds = CMTimeGetSeconds(try await asset.load(.duration))
          let durationMs = Int(seconds * 1000)
          if durationMs > 120_000 { throw self.failure("too_long") }
          // Tracking is long, blocking work, so it runs on its own queue.
          self.videoQueue.async {
            do {
              promise.resolve(try self.analyze(asset: asset, durationMs: durationMs, fps: fps, run: run))
            } catch {
              promise.reject("ERR_POSE_VIDEO", error.localizedDescription)
            }
          }
        } catch {
          promise.reject("ERR_POSE_VIDEO", error.localizedDescription)
        }
      }
    }

    AsyncFunction("analyzeRunVideo") {
      (uri: String, maxFps: Double, maxFrames: Int, promise: Promise) in
      let run = self.nextRun()
      guard let url = URL(string: uri) else {
        promise.reject("ERR_POSE_VIDEO", "That video cannot be opened.")
        return
      }
      let asset = AVURLAsset(url: url)
      Task {
        do {
          guard let track = try await asset.loadTracks(withMediaType: .video).first else {
            throw self.failure("That file has no video.")
          }
          let (range, transform, rate) = try await track.load(
            .timeRange, .preferredTransform, .nominalFrameRate)
          self.videoQueue.async {
            do {
              promise.resolve(
                try self.analyzeInOrder(
                  asset: asset, track: track, range: range, transform: transform,
                  sourceFps: Double(rate), maxFps: maxFps, maxFrames: maxFrames, run: run))
            } catch {
              promise.reject("ERR_POSE_VIDEO", error.localizedDescription)
            }
          }
        } catch {
          promise.reject("ERR_POSE_VIDEO", error.localizedDescription)
        }
      }
    }

    Function("cancelAnalysis") { _ = self.nextRun() }

    View(PoseCameraView.self) {
      Events("onPose", "onCameraError")
      Prop("active") { (view: PoseCameraView, active: Bool) in view.setActive(active) }
      Prop("facing") { (view: PoseCameraView, facing: String) in view.setFacing(facing) }
      // Only Android has to set the camera up differently for recording.
      Prop("recordVideo") { (_: PoseCameraView, _: Bool) in }
      AsyncFunction("startRecording") { (view: PoseCameraView) in view.startRecording() }
      AsyncFunction("stopRecording") { (view: PoseCameraView, promise: Promise) in
        view.stopRecording(promise)
      }
    }
  }

  private func failure(_ message: String) -> NSError {
    NSError(domain: "PoseTracking", code: 2, userInfo: [NSLocalizedDescriptionKey: message])
  }

  private func analyze(asset: AVURLAsset, durationMs: Int, fps: Double, run: Int) throws -> [String: Any] {
    // The generator applies the video's rotation, so frames arrive upright.
    let generator = AVAssetImageGenerator(asset: asset)
    generator.appliesPreferredTrackTransform = true
    generator.maximumSize = CGSize(width: 640, height: 640)
    let step = 1000 / max(1, min(30, fps))
    let tolerance = CMTime(value: CMTimeValue(step / 2), timescale: 1000)
    generator.requestedTimeToleranceBefore = tolerance
    generator.requestedTimeToleranceAfter = tolerance

    let landmarker = try PoseLandmarker(options: PoseEngine.options(mode: .video))
    var frames: [[String: Any]] = []
    let total = Int(Double(durationMs) / step)
    for index in 0..<total {
      if !isCurrent(run) { throw failure("cancelled") }
      let timeMs = Int(Double(index) * step) + 1
      try autoreleasepool {
        let time = CMTime(value: CMTimeValue(timeMs), timescale: 1000)
        guard let image = try? generator.copyCGImage(at: time, actualTime: nil) else { return }
        let result = try landmarker.detect(
          videoFrame: MPImage(uiImage: UIImage(cgImage: image)),
          timestampInMilliseconds: timeMs)
        frames.append(
          PoseEngine.pack(
            result, timeMs: timeMs,
            aspectRatio: Double(image.width) / Double(image.height), brightness: 128))
      }
      if index % 10 == 0 {
        sendEvent("onProgress", ["done": index, "total": total])
      }
    }
    if !isCurrent(run) { throw failure("cancelled") }
    return ["frames": frames, "durationMs": durationMs]
  }

  /// Every picture in order, which is far quicker at 120 a second than asking
  /// for each time by itself, and gives the exact time of each one.
  private func analyzeInOrder(
    asset: AVURLAsset, track: AVAssetTrack, range: CMTimeRange, transform: CGAffineTransform,
    sourceFps: Double, maxFps: Double, maxFrames: Int, run: Int
  ) throws -> [String: Any] {
    let fps = min(sourceFps > 0 ? sourceFps : 30, max(1, maxFps))
    let length = CMTimeGetSeconds(range.duration)
    let window = min(length, Double(maxFrames) / fps)
    let start = CMTimeGetSeconds(range.start) + (length - window) / 2
    let total = max(1, Int(window * fps))

    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(
      track: track,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw failure("The video could not be read.") }
    reader.add(output)
    reader.timeRange = CMTimeRange(
      start: CMTime(seconds: start, preferredTimescale: 600_000),
      duration: CMTime(seconds: window, preferredTimescale: 600_000))
    guard reader.startReading() else {
      throw reader.error ?? failure("The video could not be read.")
    }
    defer { reader.cancelReading() }

    let orientation = uprightOrientation(transform)
    let context = CIContext(options: [.cacheIntermediates: false])
    let landmarker = try PoseLandmarker(options: PoseEngine.options(mode: .video))
    var frames: [[String: Any]] = []
    var nextAt = -Double.infinity
    var lastMs = -1
    while frames.count < maxFrames, let sample = output.copyNextSampleBuffer() {
      if !isCurrent(run) { throw failure("cancelled") }
      try autoreleasepool {
        let at = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample))
        guard at.isFinite, at >= nextAt, let buffer = CMSampleBufferGetImageBuffer(sample) else {
          return
        }
        // A little early is fine, so an uneven 240 still gives every other one.
        nextAt = at + 0.9 / fps
        var picture = CIImage(cvPixelBuffer: buffer).oriented(orientation)
        let scale = min(1, 640 / max(picture.extent.width, picture.extent.height))
        picture = picture.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let image = context.createCGImage(picture, from: picture.extent.integral) else {
          return
        }
        let timeMs = max(lastMs + 1, Int((at * 1000).rounded()))
        lastMs = timeMs
        let result = try landmarker.detect(
          videoFrame: MPImage(uiImage: UIImage(cgImage: image)),
          timestampInMilliseconds: timeMs)
        frames.append(
          PoseEngine.pack(
            result, timeMs: timeMs,
            aspectRatio: Double(image.width) / Double(image.height), brightness: 128))
        if frames.count % 10 == 0 {
          sendEvent("onProgress", ["done": min(frames.count, total), "total": total])
        }
      }
    }
    if !isCurrent(run) { throw failure("cancelled") }
    if reader.status == .failed {
      throw reader.error ?? failure("The video could not be read.")
    }
    return ["frames": frames, "durationMs": Int(length * 1000)]
  }

  /// How to turn the stored picture so that the person stands upright.
  private func uprightOrientation(_ transform: CGAffineTransform) -> CGImagePropertyOrientation {
    let degrees = (atan2(transform.b, transform.a) * 180 / .pi).rounded()
    switch degrees {
    case 90: return .right
    case -90: return .left
    case 180, -180: return .down
    default: return .up
    }
  }
}
