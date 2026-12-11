package expo.modules.adawidgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context

/** Every place that shows stories: the AppWidgets, the ongoing notification and the Quick Settings tile. */
object Surfaces {
  val providers: List<Class<out BaseProvider>> = listOf(
    TopNewsWidget::class.java, StoryWidget::class.java, HubWidget::class.java, TrendingWidget::class.java,
    PopularWidget::class.java, UpdatesWidget::class.java, HeadlinesWidget::class.java, CardWidget::class.java,
    MarketsWidget::class.java,
  )

  /** `top` always (notification, tile and most widgets read it); the other kinds only while a widget of that kind is placed. */
  fun activeKinds(c: Context): Set<String> {
    val m = AppWidgetManager.getInstance(c)
    val out = linkedSetOf(Kind.TOP)
    for (p in providers) {
      if (m.getAppWidgetIds(ComponentName(c, p)).isEmpty()) continue
      out.add(p.getDeclaredConstructor().newInstance().kind)
    }
    return out
  }

  fun widgetCount(c: Context): Int {
    val m = AppWidgetManager.getInstance(c)
    return providers.sumOf { m.getAppWidgetIds(ComponentName(c, it)).size }
  }

  fun repaint(c: Context) {
    val m = AppWidgetManager.getInstance(c)
    for (p in providers) {
      val ids = m.getAppWidgetIds(ComponentName(c, p))
      if (ids.isEmpty()) continue
      val provider = p.getDeclaredConstructor().newInstance()
      for (id in ids) provider.paint(c, m, id)
    }
    HubNotification.update(c)
    HubTileService.refresh(c)
  }
}
