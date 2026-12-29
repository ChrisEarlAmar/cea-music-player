package dev.cea.musicplayer

import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity
import dev.cea.musicplayer.appearance.AppearancePlugin
import dev.cea.musicplayer.data.AppDataPlugin
import dev.cea.musicplayer.library.MusicLibraryPlugin
import dev.cea.musicplayer.metadata.MusicTagsPlugin
import dev.cea.musicplayer.playback.PlaybackPlugin

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(MusicLibraryPlugin::class.java)
        registerPlugin(PlaybackPlugin::class.java)
        registerPlugin(MusicTagsPlugin::class.java)
        registerPlugin(AppDataPlugin::class.java)
        registerPlugin(AppearancePlugin::class.java)
        super.onCreate(savedInstanceState)
        // Draw behind the bars on Android 14 and older too; Android 15+ always does. Must stay
        // after super.onCreate: it creates the window decor, which before the launch theme is
        // swapped out gets a title bar with the splash image in it.
        enableEdgeToEdge()
        // Without this, three-button navigation gets a grey scrim over the app's own surface.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        // Back walks the app's screens; at the root it leaves the app without stopping music.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val web = bridge.webView
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // Posted so that it runs after SystemBars has put the Android theme colour back.
        window.decorView.post {
            (bridge.getPlugin("Appearance")?.instance as? AppearancePlugin)?.apply()
        }
    }
}
