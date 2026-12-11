package expo.modules.adawidgets

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * The shell-based widgets added after the first three: Trending, Popular, Updates, Headlines (compact list), the Card and
 * Markets. They share one header (brand, title, "Günün Özeti" button, refresh) and add row layouts into a container with
 * RemoteViews.addView, so a new variant is one row layout plus a few lines here. All of them paint from cached JSON only.
 */
object Widgets {
  enum class Row { RANKED, RANKED_THUMB, UPDATE, COMPACT }

  class Spec(val kind: String, val scopeKey: String, val row: Row, val rowDp: Int, val maxRows: Int)

  // rowDp is the least height one row needs; the meta line (source, category) only shows when a row has META_MIN_DP.
  val TRENDING = Spec(Kind.TRENDING, "trending", Row.RANKED, 52, 3)
  val POPULAR = Spec(Kind.POPULAR, "popular", Row.RANKED_THUMB, 60, 5)
  val UPDATES = Spec(Kind.UPDATES, "updates", Row.UPDATE, 60, 5)
  val HEADLINES = Spec(Kind.TOP, "headlines", Row.COMPACT, 34, 5)

  private const val CHROME_DP = 36 + 20 + 8 // header + outer padding + list padding
  private const val META_MIN_DP = 62

  fun widthDp(o: Bundle) = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)

  /** Portrait: the widget is OPTION_APPWIDGET_MAX_HEIGHT dp tall (MIN_HEIGHT is its landscape height). */
  fun heightDp(o: Bundle) = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 200)

  fun briefLink(c: Context) = "${Store.scheme(c)}://ozet"

  /** Brand, title, "Günün Özeti" button and refresh. The button collapses to an icon below 250 dp, the title below 150 dp. */
  fun header(c: Context, rv: RemoteViews, id: Int, o: Bundle, scopeKey: String, kind: String, cls: Class<*>) {
    val w = widthDp(o)
    rv.setTextViewText(R.id.ada_brand, Store.brand(c))
    rv.setTextViewText(R.id.ada_scope, Copy.t(c, scopeKey))
    rv.setViewVisibility(R.id.ada_scope, if (w >= 150) View.VISIBLE else View.GONE)
    // the refresh time only shows when the data is getting old (30 min+); a fresh widget does not need the noise
    val fetched = Store.lastFetch(c, kind)
    val old = fetched > 0 && System.currentTimeMillis() - fetched > 30 * 60_000L
    rv.setTextViewText(R.id.ada_updated, if (old) "${Copy.t(c, "updated")} ${Copy.ago(c, fetched)}" else "")
    rv.setViewVisibility(R.id.ada_updated, if (old && w >= 340) View.VISIBLE else View.GONE)
    brief(c, rv, w)
    rv.setOnClickPendingIntent(R.id.ada_refresh, Renderer.broadcast(c, cls, ACTION_REFRESH, id))
    rv.setContentDescription(R.id.ada_refresh, Copy.t(c, "refresh"))
    rv.setOnClickPendingIntent(R.id.ada_header, Renderer.openIntent(c, Renderer.hubLink(c), 1))
  }

  fun brief(c: Context, rv: RemoteViews, w: Int) {
    val wide = w >= 250
    rv.setViewVisibility(R.id.ada_brief, if (wide) View.VISIBLE else View.GONE)
    rv.setViewVisibility(R.id.ada_brief_icon, if (wide) View.GONE else View.VISIBLE)
    rv.setTextViewText(R.id.ada_brief, Copy.t(c, "briefing"))
    rv.setContentDescription(R.id.ada_brief_icon, Copy.t(c, "briefing"))
    val pi = Renderer.openIntent(c, briefLink(c), 3)
    rv.setOnClickPendingIntent(R.id.ada_brief, pi)
    rv.setOnClickPendingIntent(R.id.ada_brief_icon, pi)
  }

  /** Empty state; before the very first fetch it says "loading" instead of claiming a failure. */
  private fun empty(c: Context, rv: RemoteViews, rows: Int, titleKey: String, subKey: String, link: String, kind: String) {
    val loading = Store.lastFetch(c, kind) == 0L
    rv.setViewVisibility(rows, View.GONE)
    rv.setViewVisibility(R.id.ada_empty, View.VISIBLE)
    rv.setTextViewText(R.id.ada_empty_title, Copy.t(c, if (!loading) titleKey else if (kind == Kind.MARKETS) "loadingMarkets" else "loading"))
    rv.setTextViewText(R.id.ada_empty_sub, if (loading) "" else Copy.t(c, subKey))
    rv.setOnClickPendingIntent(R.id.ada_empty, Renderer.openIntent(c, link, 2))
  }

  private fun meta(c: Context, rv: RemoteViews, it: Item, flash: Int, chip: Int, metaId: Int, withTime: Boolean) {
    val ago = Copy.ago(c, it.atMs)
    rv.setTextViewText(metaId, if (withTime && ago.isNotEmpty()) "${it.source} · $ago" else it.source)
    if (it.breaking) {
      rv.setViewVisibility(flash, View.VISIBLE)
      rv.setTextViewText(flash, Copy.t(c, "breaking"))
      rv.setViewVisibility(chip, View.GONE)
    } else {
      rv.setViewVisibility(flash, View.GONE)
      rv.setViewVisibility(chip, View.VISIBLE)
      rv.setTextViewText(chip, it.categoryLabel)
      Renderer.setCatTextColor(c, rv, chip, it.category)
    }
  }

  private fun thumb(c: Context, rv: RemoteViews, viewId: Int, it: Item) {
    val bmp = Repository.thumb(c, it.image) ?: Renderer.fallbackThumb(c, Renderer.catColor(c, it.category, "fill"))
    rv.setImageViewBitmap(viewId, bmp)
  }

  private fun describe(c: Context, it: Item): String {
    val ago = Copy.ago(c, it.atMs)
    return listOf(it.title, it.source, ago).filter { s -> s.isNotBlank() }.joinToString(", ")
  }

  private fun itemView(c: Context, spec: Spec, it: Item, i: Int, w: Int, rowDp: Int): RemoteViews {
    val layout = when (spec.row) {
      Row.RANKED -> R.layout.ada_item_ranked
      Row.RANKED_THUMB -> R.layout.ada_item_ranked_thumb
      Row.UPDATE -> R.layout.ada_item_update
      Row.COMPACT -> R.layout.ada_item_compact
    }
    val rv = RemoteViews(c.packageName, layout)
    val roomy = rowDp >= META_MIN_DP
    rv.setTextViewText(R.id.ada_title, it.title)
    when (spec.row) {
      Row.RANKED, Row.RANKED_THUMB -> {
        rv.setTextViewText(R.id.ada_rank, "${i + 1}")
        meta(c, rv, it, R.id.ada_flash, R.id.ada_chip, R.id.ada_meta, withTime = true)
        rv.setViewVisibility(R.id.ada_meta_row, if (roomy) View.VISIBLE else View.GONE)
        if (!roomy) rv.setTextViewTextSize(R.id.ada_title, TypedValue.COMPLEX_UNIT_SP, 14f)
        if (spec.row == Row.RANKED_THUMB) {
          if (w >= 190) {
            rv.setViewVisibility(R.id.ada_thumb, View.VISIBLE)
            thumb(c, rv, R.id.ada_thumb, it)
          } else {
            rv.setViewVisibility(R.id.ada_thumb, View.GONE)
          }
        }
      }
      Row.UPDATE -> {
        rv.setTextViewText(R.id.ada_time, Copy.ago(c, it.atMs))
        meta(c, rv, it, R.id.ada_flash, R.id.ada_chip, R.id.ada_meta, withTime = false)
        rv.setViewVisibility(R.id.ada_meta_row, if (roomy) View.VISIBLE else View.GONE)
        if (!roomy) rv.setTextViewTextSize(R.id.ada_title, TypedValue.COMPLEX_UNIT_SP, 14f)
      }
      Row.COMPACT -> {
        rv.setTextViewText(R.id.ada_time, Copy.ago(c, it.atMs))
        rv.setInt(R.id.ada_title, "setMaxLines", if (rowDp >= 44) 2 else 1)
        rv.setViewVisibility(R.id.ada_time, if (w >= 200) View.VISIBLE else View.GONE)
        // INVISIBLE (not GONE) keeps the dot's slot so every headline starts at the same x
        rv.setViewVisibility(R.id.ada_flash, if (it.breaking) View.VISIBLE else View.INVISIBLE)
        rv.setContentDescription(R.id.ada_flash, if (it.breaking) Copy.t(c, "breaking") else "")
      }
    }
    rv.setContentDescription(R.id.ada_item, describe(c, it))
    rv.setOnClickPendingIntent(R.id.ada_item, Renderer.openIntent(c, it.link, 300 + i))
    return rv
  }

  fun list(c: Context, id: Int, o: Bundle, spec: Spec, cls: Class<*>): RemoteViews {
    val rv = RemoteViews(c.packageName, R.layout.ada_widget_shell)
    val items = Store.list(c, spec.kind)?.items.orEmpty()
    header(c, rv, id, o, spec.scopeKey, spec.kind, cls)
    if (items.isEmpty()) {
      empty(c, rv, R.id.ada_rows, "empty", "emptySub", "${Store.scheme(c)}://", spec.kind)
      return rv
    }
    val w = widthDp(o)
    val fit = ((heightDp(o) - CHROME_DP) / spec.rowDp).coerceIn(1, spec.maxRows)
    val n = minOf(fit, items.size)
    val rowDp = (heightDp(o) - CHROME_DP) / n
    rv.removeAllViews(R.id.ada_rows)
    for (i in 0 until n) rv.addView(R.id.ada_rows, itemView(c, spec, items[i], i, w, rowDp))
    return rv
  }

  // ---- Markets -------------------------------------------------------------------------------------------------

  private fun nf(c: Context, digits: Int): NumberFormat {
    val f = NumberFormat.getNumberInstance(if (Store.lang(c) == "tr") Locale("tr", "TR") else Locale.US)
    f.minimumFractionDigits = digits
    f.maximumFractionDigits = digits
    return f
  }

  fun formatValue(c: Context, v: Double): String = nf(c, if (v >= 1000) 0 else 2).format(v)

  /** "▲ %0,3" (tr) / "▲ 0.3%" (en). Null when the server did not know the change: nothing is invented. */
  fun formatChange(c: Context, pct: Double?): String {
    if (pct == null || pct.isNaN()) return ""
    val abs = nf(c, 1).format(Math.abs(pct))
    val num = if (Store.lang(c) == "tr") "%$abs" else "$abs%"
    return when {
      Math.abs(pct) < 0.05 -> "● $num"
      pct > 0 -> "▲ $num"
      else -> "▼ $num"
    }
  }

  private fun changeWords(c: Context, pct: Double?): String {
    if (pct == null || pct.isNaN() || Math.abs(pct) < 0.05) return ""
    val tr = Store.lang(c) == "tr"
    val n = nf(c, 1).format(Math.abs(pct))
    return if (tr) (if (pct > 0) "yüzde $n yükseldi" else "yüzde $n düştü") else (if (pct > 0) "up $n percent" else "down $n percent")
  }

  fun markets(c: Context, id: Int, o: Bundle, cls: Class<*>): RemoteViews {
    val rv = RemoteViews(c.packageName, R.layout.ada_widget_markets)
    val m = Store.markets(c)
    header(c, rv, id, o, "markets", Kind.MARKETS, cls)
    val link = m?.link?.takeIf { it.isNotBlank() } ?: "${Store.scheme(c)}://rehber/fx"
    if (m == null || m.rates.isEmpty()) {
      empty(c, rv, R.id.ada_rows, "marketsEmpty", "marketsSub", link, Kind.MARKETS)
      rv.setTextViewText(R.id.ada_foot, "")
      return rv
    }
    rv.removeAllViews(R.id.ada_rows)
    for ((i, r) in m.rates.withIndex()) {
      val t = RemoteViews(c.packageName, R.layout.ada_tile_market)
      t.setTextViewText(R.id.ada_mk_label, r.label)
      t.setTextViewText(R.id.ada_mk_value, formatValue(c, r.value))
      t.setTextViewText(R.id.ada_mk_change, formatChange(c, r.changePct))
      val words = changeWords(c, r.changePct)
      t.setContentDescription(R.id.ada_item, "${r.label} ${formatValue(c, r.value)}${if (words.isEmpty()) "" else ", $words"}")
      t.setOnClickPendingIntent(R.id.ada_item, Renderer.openIntent(c, link, 400 + i))
      rv.addView(R.id.ada_rows, t)
    }
    val clock = if (m.asOfMs > 0) SimpleDateFormat("HH:mm", Locale.US).format(m.asOfMs) else ""
    rv.setTextViewText(
      R.id.ada_foot,
      if (m.stale) Copy.t(c, "stale") + (if (clock.isEmpty()) "" else " · $clock") else if (clock.isEmpty()) "" else "${Copy.t(c, "asOf")} $clock",
    )
    return rv
  }

  // ---- Card ----------------------------------------------------------------------------------------------------

  fun card(c: Context, id: Int, o: Bundle, cls: Class<*>): RemoteViews {
    val rv = RemoteViews(c.packageName, R.layout.ada_widget_card)
    val items = Store.top(c)?.items.orEmpty()
    rv.setTextViewText(R.id.ada_brand, Store.brand(c))
    brief(c, rv, widthDp(o))
    if (items.isEmpty()) {
      rv.setViewVisibility(R.id.ada_card_body, View.GONE)
      rv.setViewVisibility(R.id.ada_card_text, View.GONE)
      rv.setViewVisibility(R.id.ada_empty, View.VISIBLE)
      rv.setTextViewText(R.id.ada_empty_title, Copy.t(c, "empty"))
      rv.setTextViewText(R.id.ada_empty_sub, Copy.t(c, "emptySub"))
      rv.setOnClickPendingIntent(R.id.ada_empty, Renderer.openIntent(c, "${Store.scheme(c)}://", 2))
      return rv
    }
    val it = items[0]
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
      Renderer.setCatTextColor(c, rv, R.id.ada_chip0, it.category)
    }
    rv.setImageViewBitmap(
      R.id.ada_thumb0,
      Repository.thumb(c, it.image) ?: Renderer.fallbackThumb(c, Renderer.catColor(c, it.category, "fill"), 320),
    )
    // the text block yields to the photo when the widget is short
    rv.setViewVisibility(R.id.ada_card_body, View.VISIBLE)
    rv.setViewVisibility(R.id.ada_card_text, View.VISIBLE)
    rv.setContentDescription(R.id.ada_card_text, describe(c, it))
    val open = Renderer.openIntent(c, it.link, 210)
    rv.setOnClickPendingIntent(R.id.ada_card_text, open)
    rv.setOnClickPendingIntent(R.id.ada_thumb0, open)
    return rv
  }
}
