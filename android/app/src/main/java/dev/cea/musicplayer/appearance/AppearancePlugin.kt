package dev.cea.musicplayer.appearance

import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.LayerDrawable
import android.view.Gravity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Paints the window behind the transparent system bars in the app theme's surface
 * colour. Capacitor's SystemBars handles icon contrast but resets this background
 * to the Android theme's colour, so it is applied again after a configuration change.
 */
@CapacitorPlugin(name = "Appearance")
class AppearancePlugin : Plugin() {
    private var color: Int? = null
    private var bottomColor: Int? = null

    @PluginMethod
    fun setBackground(call: PluginCall) {
        val parsed: Int
        val bottom: Int
        try {
            parsed = Color.parseColor(call.getString("color") ?: "")
            bottom = Color.parseColor(call.getString("bottomColor") ?: "")
        } catch (failure: IllegalArgumentException) {
            call.reject("Not a colour", "VALIDATION_FAILED")
            return
        }
        color = parsed
        bottomColor = bottom
        activity.runOnUiThread {
            apply()
            call.resolve()
        }
    }

    fun apply() {
        val value = color ?: return
        val bottom = bottomColor ?: value
        val decor = activity.window.decorView
        val barHeight = ViewCompat.getRootWindowInsets(decor)
            ?.getInsets(WindowInsetsCompat.Type.navigationBars())?.bottom ?: 0
        // On older WebViews the page stops above the navigation bar, so this strip is what shows there.
        val background = LayerDrawable(arrayOf(ColorDrawable(value), ColorDrawable(bottom)))
        background.setLayerGravity(1, Gravity.BOTTOM)
        background.setLayerHeight(1, barHeight)
        decor.background = background
        @Suppress("DEPRECATION") // ignored from Android 15, needed below it
        activity.window.navigationBarColor = bottom
        bridge.webView.setBackgroundColor(value)
    }
}
