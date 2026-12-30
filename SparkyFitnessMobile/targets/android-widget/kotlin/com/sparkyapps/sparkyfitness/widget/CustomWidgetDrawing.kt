package com.sparkyapps.sparkyfitness.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.graphics.Shader
import androidx.core.graphics.PathParser
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt
import org.json.JSONObject

/**
 * Paints the shapes the app sent: SVG paths, filled or stroked. What a ring, a
 * bar or a chart looks like is decided in androidCustomWidgetPlan.ts.
 */
internal object CustomWidgetDrawing {
    // A widget update may carry only so many pixels (1.5 screens' worth).
    private const val MAX_PIXELS = 600_000f

    /**
     * [width] and [height] are pixels on screen; [strokeScale] turns the
     * line widths into pixels, so a stretched chart keeps even lines.
     * [waterProgress] replaces the progress of a line that follows water.
     */
    fun draw(
        node: JSONObject,
        width: Float,
        height: Float,
        strokeScale: Float,
        dayOver: Boolean,
        waterProgress: Float?,
    ): Bitmap {
        val shrink = minOf(1f, sqrt(MAX_PIXELS / max(1f, width * height)))
        val w = max(1, (width * shrink).roundToInt())
        val h = max(1, (height * shrink).roundToInt())
        val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val matrix = Matrix().apply {
            setScale(w / node.getDouble("vw").toFloat(), h / node.getDouble("vh").toFloat())
        }
        val stroke = strokeScale * shrink
        val shapes = node.getJSONArray("shapes")
        for (i in 0 until shapes.length()) {
            drawShape(canvas, shapes.getJSONObject(i), matrix, stroke, dayOver, waterProgress)
        }
        return bitmap
    }

    private fun drawShape(
        canvas: Canvas,
        shape: JSONObject,
        matrix: Matrix,
        stroke: Float,
        dayOver: Boolean,
        waterProgress: Float?,
    ) {
        // Moved to pixels before it is stroked, or a stretch would also
        // stretch the line.
        var path = PathParser.createPathFromPathData(shape.getString("d"))
        path.transform(matrix)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.parseColor(shape.getString("color")) }
        if (shape.has("line")) {
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = shape.getDouble("line").toFloat() * stroke
            paint.strokeCap = Paint.Cap.ROUND
            paint.strokeJoin = Paint.Join.ROUND
        }
        shape.optJSONArray("dash")?.let { dash ->
            paint.strokeCap = Paint.Cap.BUTT
            paint.pathEffect = DashPathEffect(
                floatArrayOf(dash.getDouble(0).toFloat() * stroke, dash.getDouble(1).toFloat() * stroke),
                0f,
            )
        }
        if (shape.has("trim")) {
            val live = waterProgress.takeIf { shape.optString("live") == "water" }
            val progress = (live ?: if (dayOver) 0f else shape.getDouble("trim").toFloat()).coerceIn(0f, 1f)
            // Nothing yet: a round cap alone would leave a dot.
            if (progress <= 0f) return
            val measure = PathMeasure(path, false)
            path = Path().also { measure.getSegment(0f, measure.length * progress, it, true) }
        }
        if (shape.optBoolean("fade")) {
            val bounds = RectF().also { path.computeBounds(it, true) }
            paint.shader = LinearGradient(
                0f, bounds.top, 0f, bounds.bottom,
                paint.color, paint.color and 0x00FFFFFF, Shader.TileMode.CLAMP,
            )
            // The colors carry the alpha; the paint's own would thin them again.
            paint.alpha = 255
        }
        canvas.drawPath(path, paint)
    }

    /** The two ends from corner to corner; small, as it is stretched to fit. */
    fun gradient(from: Int, to: Int): Bitmap {
        val size = 64
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val paint = Paint().apply {
            shader = LinearGradient(0f, 0f, size.toFloat(), size.toFloat(), from, to, Shader.TileMode.CLAMP)
        }
        Canvas(bitmap).drawRect(0f, 0f, size.toFloat(), size.toFloat(), paint)
        return bitmap
    }
}
