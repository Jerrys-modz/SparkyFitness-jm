package expo.modules.posetracking

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.Build
import android.os.SystemClock

/**
 * Reads a video's pictures one after another. Asking for each time by itself
 * decodes from the last key frame every time, which is far too slow at 120
 * pictures a second.
 */
internal object SequentialVideoReader {
  private const val WAIT_US = 10_000L
  private const val STUCK_MS = 15_000L
  private const val LONGEST_SIDE = 640

  /**
   * Gives up to [maxFrames] upright pictures from the middle of the video to
   * [onFrame], with their own times and about how many there will be. Returns
   * the length of the video in milliseconds.
   */
  fun read(
    context: Context,
    uri: Uri,
    maxFps: Double,
    maxFrames: Int,
    isCancelled: () -> Boolean,
    onFrame: (bitmap: Bitmap, timeMs: Long, total: Int) -> Unit,
  ): Long {
    val extractor = MediaExtractor()
    var decoder: MediaCodec? = null
    try {
      extractor.setDataSource(context, uri, null)
      val track = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true
      } ?: throw IllegalStateException("That file has no video.")
      extractor.selectTrack(track)
      val format = extractor.getTrackFormat(track)
      val durationUs =
        if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
      val rotation = number(format, MediaFormat.KEY_ROTATION)?.toInt() ?: 0
      val sourceFps = number(format, MediaFormat.KEY_FRAME_RATE)?.takeIf { it > 0 } ?: 30.0
      val fps = minOf(sourceFps, maxOf(1.0, maxFps))
      val windowUs = minOf(durationUs, (maxFrames / fps * 1_000_000).toLong())
      val startUs = (durationUs - windowUs) / 2
      val total = maxOf(1, (windowUs / 1_000_000.0 * fps).toInt())
      extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC)

      format.setInteger(
        MediaFormat.KEY_COLOR_FORMAT,
        MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible,
      )
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        format.setInteger(
          MediaFormat.KEY_COLOR_TRANSFER_REQUEST, MediaFormat.COLOR_TRANSFER_SDR_VIDEO,
        )
      }
      val codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      decoder = codec
      codec.configure(format, null, null, 0)
      codec.start()

      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var count = 0
      var nextUs = startUs
      var lastMs = -1L
      var progressAt = SystemClock.elapsedRealtime()
      while (count < maxFrames) {
        if (isCancelled()) throw IllegalStateException("cancelled")
        if (!inputDone) {
          val input = codec.dequeueInputBuffer(WAIT_US)
          if (input >= 0) {
            val size = extractor.readSampleData(codec.getInputBuffer(input)!!, 0)
            if (size < 0) {
              codec.queueInputBuffer(input, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              codec.queueInputBuffer(input, 0, size, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val output = codec.dequeueOutputBuffer(info, WAIT_US)
        if (output < 0) {
          if (SystemClock.elapsedRealtime() - progressAt > STUCK_MS) {
            throw IllegalStateException("The video could not be read.")
          }
          continue
        }
        val atUs = info.presentationTimeUs
        val ended = info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0
        val bitmap = try {
          if (info.size > 0 && atUs >= nextUs) {
            codec.getOutputImage(output)?.use { upright(it, rotation) }
          } else {
            null
          }
        } finally {
          codec.releaseOutputBuffer(output, false)
        }
        if (bitmap != null) {
          // A little early is fine, so an uneven 240 still gives every other one.
          nextUs = atUs + (900_000 / fps).toLong()
          lastMs = maxOf(lastMs + 1, atUs / 1000)
          count += 1
          onFrame(bitmap, lastMs, total)
        }
        progressAt = SystemClock.elapsedRealtime()
        if (ended) break
      }
      if (isCancelled()) throw IllegalStateException("cancelled")
      return durationUs / 1000
    } finally {
      decoder?.release()
      extractor.release()
    }
  }

  /** Some phones store these as a float and some as a whole number. */
  private fun number(format: MediaFormat, key: String): Double? {
    if (!format.containsKey(key)) return null
    return runCatching { format.getInteger(key).toDouble() }
      .recoverCatching { format.getFloat(key).toDouble() }
      .getOrNull()
  }

  /** A small upright copy. Nearest pixels are enough to find a body. */
  private fun upright(image: Image, rotation: Int): Bitmap {
    if (image.format != ImageFormat.YUV_420_888) {
      throw IllegalStateException("The video could not be read.")
    }
    val crop = image.cropRect
    val sideways = rotation == 90 || rotation == 270
    val fullWidth = if (sideways) crop.height() else crop.width()
    val fullHeight = if (sideways) crop.width() else crop.height()
    val scale = minOf(1.0, LONGEST_SIDE.toDouble() / maxOf(fullWidth, fullHeight))
    val width = maxOf(1, (fullWidth * scale).toInt())
    val height = maxOf(1, (fullHeight * scale).toInt())

    val (yPlane, uPlane, vPlane) = image.planes
    val pixels = IntArray(width * height)
    for (row in 0 until height) {
      val uprightY = minOf(fullHeight - 1, (row / scale).toInt())
      for (column in 0 until width) {
        val uprightX = minOf(fullWidth - 1, (column / scale).toInt())
        val x = crop.left + when (rotation) {
          90 -> uprightY
          180 -> crop.width() - 1 - uprightX
          270 -> crop.width() - 1 - uprightY
          else -> uprightX
        }
        val y = crop.top + when (rotation) {
          90 -> crop.height() - 1 - uprightX
          180 -> crop.height() - 1 - uprightY
          270 -> uprightX
          else -> uprightY
        }
        val luma = 1.164f * (sample(yPlane, x, y) - 16)
        val u = sample(uPlane, x / 2, y / 2) - 128
        val v = sample(vPlane, x / 2, y / 2) - 128
        val red = (luma + 1.596f * v).toInt().coerceIn(0, 255)
        val green = (luma - 0.392f * u - 0.813f * v).toInt().coerceIn(0, 255)
        val blue = (luma + 2.017f * u).toInt().coerceIn(0, 255)
        pixels[row * width + column] =
          (0xff shl 24) or (red shl 16) or (green shl 8) or blue
      }
    }
    return Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888)
  }

  private fun sample(plane: Image.Plane, x: Int, y: Int): Int =
    plane.buffer.get(y * plane.rowStride + x * plane.pixelStride).toInt() and 0xff
}
