package expo.modules.adawidgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.os.Bundle

const val ACTION_NEXT = "expo.modules.adawidgets.NEXT"
const val ACTION_REFRESH = "expo.modules.adawidgets.REFRESH"

abstract class BaseProvider : AppWidgetProvider() {
  /** Which `?kind=` of /v1/widget/top this widget paints (the refresh job fetches only kinds that are on screen). */
  open val kind: String = Kind.TOP

  /** Draws this widget instance from the cached stories. Never touches the network. */
  abstract fun paint(c: Context, m: AppWidgetManager, id: Int)

  override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) {
    for (id in ids) paint(c, m, id)
    val stale = System.currentTimeMillis() - Store.lastFetch(c, kind) > 10 * 60_000L
    if (stale) Scheduler.refreshNow(c)
  }

  override fun onAppWidgetOptionsChanged(c: Context, m: AppWidgetManager, id: Int, options: Bundle) {
    paint(c, m, id) // resized: show more or fewer rows
  }

  override fun onEnabled(c: Context) {
    Scheduler.schedule(c)
    Scheduler.refreshNow(c)
  }

  override fun onDisabled(c: Context) {
    Scheduler.cancelIfUnused(c)
  }

  override fun onReceive(c: Context, intent: Intent) {
    when (intent.action) {
      ACTION_NEXT -> {
        Store.bumpCursor(c)
        Surfaces.repaint(c)
      }
      ACTION_REFRESH -> {
        Scheduler.refreshNow(c)
        Surfaces.repaint(c)
      }
      else -> super.onReceive(c, intent)
    }
  }
}

class TopNewsWidget : BaseProvider() {
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Renderer.list(c, id, m.getAppWidgetOptions(id), hub = false, TopNewsWidget::class.java))
  }
}

/** The "swipe left from home" surface: tall, always-fresh list meant to live alone on the leftmost home screen. */
class HubWidget : BaseProvider() {
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Renderer.list(c, id, m.getAppWidgetOptions(id), hub = true, HubWidget::class.java))
  }
}

class StoryWidget : BaseProvider() {
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Renderer.story(c, id, StoryWidget::class.java))
  }
}

class TrendingWidget : BaseProvider() {
  override val kind = Kind.TRENDING
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.list(c, id, m.getAppWidgetOptions(id), Widgets.TRENDING, TrendingWidget::class.java))
  }
}

class PopularWidget : BaseProvider() {
  override val kind = Kind.POPULAR
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.list(c, id, m.getAppWidgetOptions(id), Widgets.POPULAR, PopularWidget::class.java))
  }
}

class UpdatesWidget : BaseProvider() {
  override val kind = Kind.UPDATES
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.list(c, id, m.getAppWidgetOptions(id), Widgets.UPDATES, UpdatesWidget::class.java))
  }
}

/** Compact list of the top headlines (one or two lines each, no photos). */
class HeadlinesWidget : BaseProvider() {
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.list(c, id, m.getAppWidgetOptions(id), Widgets.HEADLINES, HeadlinesWidget::class.java))
  }
}

class CardWidget : BaseProvider() {
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.card(c, id, m.getAppWidgetOptions(id), CardWidget::class.java))
  }
}

class MarketsWidget : BaseProvider() {
  override val kind = Kind.MARKETS
  override fun paint(c: Context, m: AppWidgetManager, id: Int) {
    m.updateAppWidget(id, Widgets.markets(c, id, m.getAppWidgetOptions(id), MarketsWidget::class.java))
  }
}
