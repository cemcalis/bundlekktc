package expo.modules.adawidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationManagerCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS bridge. The app calls `configure` whenever the API url, language, district or the Haber Merkezi notification
 * switch changes; the widgets then refresh themselves every 15 minutes through WorkManager (no app process needed).
 */
class AdaWidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AdaWidgets")

    Function("configure") { apiUrl: String?, lang: String?, district: String?, hubNotification: Boolean? ->
      val c = context
      Store.saveConfig(c, apiUrl, lang, district, hubNotification)
      Scheduler.schedule(c)
      Scheduler.refreshNow(c)
      if (hubNotification == false) HubNotification.cancel(c)
      Surfaces.repaint(c)
    }

    Function("refreshNow") { Scheduler.refreshNow(context) }

    Function("isPinSupported") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported
    }

    /** Asks the launcher to pin a widget ("top", "story" or "hub"); the user confirms in the system dialog. */
    Function("requestPin") { kind: String ->
      val c = context
      val provider = Renderer.pinProvider(c, kind)
      val m = AppWidgetManager.getInstance(c)
      if (provider == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O || !m.isRequestPinAppWidgetSupported) {
        false
      } else {
        val cb = PendingIntent.getBroadcast(
          c, 500, Intent(c, TopNewsWidget::class.java).setAction(ACTION_REFRESH),
          PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        m.requestPinAppWidget(provider, null, cb)
      }
    }

    Function("getStatus") {
      val c = context
      mapOf(
        "widgets" to Surfaces.widgetCount(c),
        "lastFetch" to Store.lastFetch(c),
        "items" to (Store.top(c)?.items?.size ?: 0),
        "notificationsAllowed" to NotificationManagerCompat.from(c).areNotificationsEnabled(),
        "hubNotification" to Store.config(c).hubNotification,
      )
    }
  }
}
