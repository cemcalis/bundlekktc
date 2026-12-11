package expo.modules.adawidgets

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** Optional persistent "Haber Merkezi" notification (the always-reachable news hub, opt-in from the app). */
object HubNotification {
  private const val CHANNEL = "ada_hub"
  private const val ID = 4711

  private fun ensureChannel(c: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = c.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL) != null) return
    val ch = NotificationChannel(CHANNEL, Copy.t(c, "hub"), NotificationManager.IMPORTANCE_LOW)
    ch.setShowBadge(false)
    ch.setSound(null, null)
    ch.enableVibration(false)
    ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    nm.createNotificationChannel(ch)
  }

  fun cancel(c: Context) {
    NotificationManagerCompat.from(c).cancel(ID)
  }

  fun update(c: Context) {
    val cfg = Store.config(c)
    if (!cfg.hubNotification) {
      cancel(c)
      return
    }
    val nm = NotificationManagerCompat.from(c)
    if (!nm.areNotificationsEnabled()) return
    val items = Store.top(c)?.items.orEmpty().take(5)
    ensureChannel(c)
    val hub = Renderer.openIntent(c, Renderer.hubLink(c), 300)
    val style = NotificationCompat.InboxStyle().setBigContentTitle("${Store.brand(c)} · ${Copy.t(c, "hub")}")
    items.forEach { style.addLine(it.title) }
    val refresh = PendingIntent.getBroadcast(
      c, 301, Intent(c, TopNewsWidget::class.java).setAction(ACTION_REFRESH),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val n = NotificationCompat.Builder(c, CHANNEL)
      .setSmallIcon(R.drawable.ada_mark)
      .setContentTitle("${Store.brand(c)} · ${Copy.t(c, "hub")}")
      .setContentText(items.firstOrNull()?.title ?: Copy.t(c, "notifText"))
      .setStyle(style)
      .setContentIntent(hub)
      .addAction(0, Copy.t(c, "refresh"), refresh)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .build()
    try {
      nm.notify(ID, n)
    } catch (_: SecurityException) {
      // POST_NOTIFICATIONS not granted
    }
  }
}

/** Quick Settings tile: one tap from the notification shade into the Haber Merkezi. */
class HubTileService : TileService() {
  override fun onStartListening() {
    paint(this, qsTile)
  }

  override fun onClick() {
    val link = Renderer.hubLink(this)
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (Build.VERSION.SDK_INT >= 34) {
      startActivityAndCollapse(PendingIntent.getActivity(this, 400, intent, PendingIntent.FLAG_IMMUTABLE))
    } else {
      @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
      startActivityAndCollapse(intent)
    }
  }

  companion object {
    fun paint(c: Context, tile: Tile?) {
      tile ?: return
      tile.label = Copy.t(c, "hub")
      tile.state = Tile.STATE_ACTIVE
      if (Build.VERSION.SDK_INT >= 29) tile.subtitle = Store.top(c)?.items?.firstOrNull()?.title
      tile.updateTile()
    }

    fun refresh(c: Context) {
      try {
        TileService.requestListeningState(c, ComponentName(c, HubTileService::class.java))
      } catch (_: Exception) {
      }
    }
  }
}
