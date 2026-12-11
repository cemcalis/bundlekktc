package expo.modules.adawidgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews

object Renderer {
  private val ROWS = intArrayOf(R.id.ada_row0, R.id.ada_row1, R.id.ada_row2, R.id.ada_row3, R.id.ada_row4, R.id.ada_row5)
  private val CHIP = intArrayOf(R.id.ada_chip0, R.id.ada_chip1, R.id.ada_chip2, R.id.ada_chip3, R.id.ada_chip4, R.id.ada_chip5)
  private val FLASH = intArrayOf(R.id.ada_flash0, R.id.ada_flash1, R.id.ada_flash2, R.id.ada_flash3, R.id.ada_flash4, R.id.ada_flash5)
  private val TITLE = intArrayOf(R.id.ada_title0, R.id.ada_title1, R.id.ada_title2, R.id.ada_title3, R.id.ada_title4, R.id.ada_title5)
  private val META = intArrayOf(R.id.ada_meta0, R.id.ada_meta1, R.id.ada_meta2, R.id.ada_meta3, R.id.ada_meta4, R.id.ada_meta5)
  private val THUMB = intArrayOf(R.id.ada_thumb0, R.id.ada_thumb1, R.id.ada_thumb2, R.id.ada_thumb3, R.id.ada_thumb4, R.id.ada_thumb5)

  fun openIntent(c: Context, link: String, code: Int): PendingIntent {
    val i = Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(c.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun hubLink(c: Context) = "${Store.scheme(c)}://haber-merkezi"

  internal fun broadcast(c: Context, cls: Class<*>, action: String, id: Int): PendingIntent {
    val i = Intent(c, cls).setAction(action)
    return PendingIntent.getBroadcast(c, id * 7 + action.hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  internal fun catColor(c: Context, cat: String, kind: String): Int {
    val known = setOf("gundem", "siyaset", "ekonomi", "spor", "teknoloji", "yasam", "magazin", "dunya")
    val id = c.resources.getIdentifier("ada_cat_${if (cat in known) cat else "gundem"}_$kind", "color", c.packageName)
    return c.getColor(if (id != 0) id else R.color.ada_brand)
  }

  /** A text color that follows the system theme even though the widget is only painted once (API 31+: light and dark pair). */
  internal fun setCatTextColor(c: Context, rv: RemoteViews, viewId: Int, cat: String) {
    val light = catColor(c.nightContext(false), cat, "text")
    val dark = catColor(c.nightContext(true), cat, "text")
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) rv.setColorInt(viewId, "setTextColor", light, dark)
    else rv.setTextColor(viewId, catColor(c, cat, "text"))
  }

  private fun Context.nightContext(night: Boolean): Context {
    val cfg = Configuration(resources.configuration)
    cfg.uiMode = (cfg.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
      (if (night) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO)
    return createConfigurationContext(cfg)
  }

  /** No photo: a category-colored tile with the brand mark, never an empty hole. */
  internal fun fallbackThumb(c: Context, color: Int, size: Int = 96): Bitmap {
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val cv = Canvas(bmp)
    cv.drawColor(color)
    val q = size / 4
    c.getDrawable(R.drawable.ada_mark)?.mutate()?.let {
      it.setBounds(q, q, size - q, size - q)
      it.setTint(c.getColor(R.color.ada_on_image))
      it.draw(cv)
    }
    return bmp
  }

  /** Rows that fit: header 40 dp, each row about 60 dp (thumbnail 44 dp + padding). */
  private fun rowsFor(options: Bundle, hub: Boolean): Int {
    val maxRows = if (hub) 6 else 5
    // portrait: the widget is OPTION_APPWIDGET_MAX_HEIGHT dp tall (MIN_HEIGHT is its landscape height)
    val h = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, if (hub) 400 else 220)
    return ((h - 56) / 66).coerceIn(1, maxRows)
  }

  fun list(c: Context, id: Int, options: Bundle, hub: Boolean, cls: Class<*>): RemoteViews {
    val rv = RemoteViews(c.packageName, R.layout.ada_widget_list)
    val top = Store.top(c)
    val items = top?.items.orEmpty()
    val w = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
    val rows = minOf(rowsFor(options, hub), items.size)

    rv.setTextViewText(R.id.ada_brand, Store.brand(c))
    rv.setTextViewText(R.id.ada_scope, if (hub) Copy.t(c, "hub") else Copy.t(c, "top"))
    rv.setViewVisibility(R.id.ada_scope, if (w >= 200) View.VISIBLE else View.GONE)
    val fetched = Store.lastFetch(c)
    rv.setTextViewText(R.id.ada_updated, if (fetched > 0) Copy.ago(c, fetched) else "")
    rv.setOnClickPendingIntent(R.id.ada_refresh, broadcast(c, cls, ACTION_REFRESH, id))
    rv.setOnClickPendingIntent(R.id.ada_header, openIntent(c, hubLink(c), 1))
    rv.setContentDescription(R.id.ada_refresh, Copy.t(c, "refresh"))

    val empty = items.isEmpty()
    rv.setViewVisibility(R.id.ada_list, if (empty) View.GONE else View.VISIBLE)
    rv.setViewVisibility(R.id.ada_empty, if (empty) View.VISIBLE else View.GONE)
    if (empty) {
      rv.setTextViewText(R.id.ada_empty_title, Copy.t(c, "empty"))
      rv.setTextViewText(R.id.ada_empty_sub, Copy.t(c, "emptySub"))
      rv.setOnClickPendingIntent(R.id.ada_empty, openIntent(c, "${Store.scheme(c)}://", 2))
      return rv
    }
    for (i in ROWS.indices) {
      if (i >= rows) {
        rv.setViewVisibility(ROWS[i], View.GONE)
        continue
      }
      val it = items[i]
      rv.setViewVisibility(ROWS[i], View.VISIBLE)
      rv.setTextViewText(TITLE[i], it.title)
      val ago = Copy.ago(c, it.atMs)
      rv.setTextViewText(META[i], if (ago.isEmpty()) it.source else "${it.source} · $ago")
      if (it.breaking) {
        rv.setViewVisibility(FLASH[i], View.VISIBLE)
        rv.setTextViewText(FLASH[i], Copy.t(c, "breaking"))
        rv.setViewVisibility(CHIP[i], View.GONE)
      } else {
        rv.setViewVisibility(FLASH[i], View.GONE)
        rv.setViewVisibility(CHIP[i], View.VISIBLE)
        rv.setTextViewText(CHIP[i], it.categoryLabel)
        setCatTextColor(c, rv, CHIP[i], it.category)
      }
      val bmp = Repository.thumb(c, it.image)
      if (bmp != null) {
        rv.setImageViewBitmap(THUMB[i], bmp)
      } else {
        rv.setImageViewBitmap(THUMB[i], fallbackThumb(c, catColor(c, it.category, "fill")))
      }
      rv.setViewVisibility(THUMB[i], if (w >= 150) View.VISIBLE else View.GONE)
      rv.setOnClickPendingIntent(ROWS[i], openIntent(c, it.link, 100 + i))
    }
    return rv
  }

  fun story(c: Context, id: Int, cls: Class<*>): RemoteViews {
    val rv = RemoteViews(c.packageName, R.layout.ada_widget_story)
    val items = Store.top(c)?.items.orEmpty()
    rv.setTextViewText(R.id.ada_brand, Store.brand(c))
    if (items.isEmpty()) {
      rv.setViewVisibility(R.id.ada_story_body, View.GONE)
      rv.setViewVisibility(R.id.ada_empty, View.VISIBLE)
      rv.setTextViewText(R.id.ada_empty_title, Copy.t(c, "empty"))
      rv.setTextViewText(R.id.ada_empty_sub, Copy.t(c, "emptySub"))
      rv.setOnClickPendingIntent(R.id.ada_empty, openIntent(c, "${Store.scheme(c)}://", 2))
      return rv
    }
    val idx = ((Store.cursor(c) % items.size) + items.size) % items.size
    val it = items[idx]
    rv.setViewVisibility(R.id.ada_story_body, View.VISIBLE)
    rv.setViewVisibility(R.id.ada_empty, View.GONE)
    rv.setTextViewText(R.id.ada_title0, it.title)
    val ago = Copy.ago(c, it.atMs)
    rv.setTextViewText(R.id.ada_meta0, if (ago.isEmpty()) it.source else "${it.source} · $ago")
    if (it.breaking) {
      rv.setViewVisibility(R.id.ada_flash0, View.VISIBLE)
      rv.setTextViewText(R.id.ada_flash0, Copy.t(c, "breaking"))
      rv.setViewVisibility(R.id.ada_chip0, View.GONE)
    } else {
      rv.setViewVisibility(R.id.ada_flash0, View.GONE)
      rv.setViewVisibility(R.id.ada_chip0, View.VISIBLE)
      rv.setTextViewText(R.id.ada_chip0, it.categoryLabel)
      setCatTextColor(c, rv, R.id.ada_chip0, it.category)
    }
    val bmp = Repository.thumb(c, it.image)
    if (bmp != null) {
      rv.setImageViewBitmap(R.id.ada_thumb0, bmp)
    } else {
      rv.setImageViewBitmap(R.id.ada_thumb0, fallbackThumb(c, catColor(c, it.category, "fill")))
    }
    rv.setViewVisibility(R.id.ada_next, if (items.size > 1) View.VISIBLE else View.GONE)
    rv.setContentDescription(R.id.ada_next, Copy.t(c, "next"))
    rv.setOnClickPendingIntent(R.id.ada_next, broadcast(c, cls, ACTION_NEXT, id))
    rv.setOnClickPendingIntent(R.id.ada_story_body, openIntent(c, it.link, 200))
    return rv
  }

  fun pinProvider(c: Context, kind: String): ComponentName? = when (kind) {
    "top" -> ComponentName(c, TopNewsWidget::class.java)
    "story" -> ComponentName(c, StoryWidget::class.java)
    "hub" -> ComponentName(c, HubWidget::class.java)
    "trending" -> ComponentName(c, TrendingWidget::class.java)
    "popular" -> ComponentName(c, PopularWidget::class.java)
    "updates" -> ComponentName(c, UpdatesWidget::class.java)
    "card" -> ComponentName(c, CardWidget::class.java)
    "list" -> ComponentName(c, HeadlinesWidget::class.java)
    "markets" -> ComponentName(c, MarketsWidget::class.java)
    else -> null
  }
}
