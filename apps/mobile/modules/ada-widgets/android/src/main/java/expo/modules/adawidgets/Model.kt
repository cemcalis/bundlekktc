package expo.modules.adawidgets

import android.content.Context
import android.content.pm.PackageManager
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone

/** One story of GET /v1/widget/top (docs/WIDGETS.md). Parsing is tolerant: unknown fields are ignored. */
data class Item(
  val id: String,
  val shortId: String,
  val title: String,
  val source: String,
  val category: String,
  val categoryLabel: String,
  val atMs: Long,
  val breaking: Boolean,
  val image: String?,
  val link: String,
)

data class Top(val generatedAtMs: Long, val ttlSec: Int, val hub: String, val items: List<Item>)

/** One reading of the markets mini widget (`?kind=markets`): USD, EUR, gram gold in TRY. */
data class Rate(val code: String, val label: String, val value: Double, val changePct: Double?)

data class Markets(val rates: List<Rate>, val stale: Boolean, val asOfMs: Long, val link: String)

/** The server list kinds (`?kind=`). `top` also feeds the notification, the tile, the story and hub widgets. */
object Kind {
  const val TOP = "top"
  const val TRENDING = "trending"
  const val POPULAR = "popular"
  const val UPDATES = "updates"
  const val MARKETS = "markets"
}

data class Config(val apiUrl: String?, val lang: String?, val district: String?, val hubNotification: Boolean)

/** Everything the widgets know lives in one SharedPreferences file plus a small thumbnail cache dir. */
object Store {
  private const val PREFS = "ada_widgets"

  private fun prefs(c: Context) = c.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  /** Values the config plugin writes into the manifest at prebuild (api url, scheme, brand, site). */
  fun meta(c: Context, key: String): String? =
    try {
      c.packageManager.getApplicationInfo(c.packageName, PackageManager.GET_META_DATA).metaData?.getString(key)
    } catch (_: Exception) {
      null
    }

  val brand: (Context) -> String = { meta(it, "ada.widgets.brand") ?: "Ada" }
  val scheme: (Context) -> String = { meta(it, "ada.widgets.scheme") ?: "ada" }

  fun config(c: Context): Config {
    val p = prefs(c)
    return Config(
      apiUrl = p.getString("apiUrl", null)?.takeIf { it.startsWith("http") } ?: meta(c, "ada.widgets.apiUrl"),
      lang = p.getString("lang", null)?.takeIf { it.isNotBlank() },
      district = p.getString("district", null)?.takeIf { it.isNotBlank() },
      hubNotification = p.getBoolean("hubNotification", false),
    )
  }

  fun saveConfig(c: Context, apiUrl: String?, lang: String?, district: String?, hub: Boolean?) {
    val e = prefs(c).edit()
    if (apiUrl != null) e.putString("apiUrl", apiUrl.trimEnd('/'))
    if (lang != null) e.putString("lang", lang)
    if (district != null) e.putString("district", district)
    if (hub != null) e.putBoolean("hubNotification", hub)
    e.apply()
  }

  fun saveTop(c: Context, json: String) = saveKind(c, Kind.TOP, json)

  /** Stores the last good JSON of one `?kind=`; the legacy `top` / `fetchedAt` keys stay for the first widgets. */
  fun saveKind(c: Context, kind: String, json: String) {
    val now = System.currentTimeMillis()
    val e = prefs(c).edit().putString(if (kind == Kind.TOP) "top" else "kind_$kind", json)
    e.putLong(if (kind == Kind.TOP) "fetchedAt" else "fetchedAt_$kind", now)
    e.apply()
  }

  fun lastFetch(c: Context): Long = prefs(c).getLong("fetchedAt", 0L)

  fun etag(c: Context, kind: String): String? = prefs(c).getString("etag_$kind", null)

  fun saveEtag(c: Context, kind: String, etag: String?) {
    prefs(c).edit().apply { if (etag.isNullOrBlank()) remove("etag_$kind") else putString("etag_$kind", etag) }.apply()
  }

  /** Server said "not modified": the cached copy is current, only its fetch time moves. */
  fun touch(c: Context, kind: String) {
    prefs(c).edit().putLong(if (kind == Kind.TOP) "fetchedAt" else "fetchedAt_$kind", System.currentTimeMillis()).apply()
  }

  fun lastFetch(c: Context, kind: String): Long =
    if (kind == Kind.TOP) lastFetch(c) else prefs(c).getLong("fetchedAt_$kind", 0L)

  fun top(c: Context): Top? = list(c, Kind.TOP)

  fun list(c: Context, kind: String): Top? {
    val s = prefs(c).getString(if (kind == Kind.TOP) "top" else "kind_$kind", null) ?: return null
    return try {
      parseTop(s)
    } catch (e: Exception) {
      android.util.Log.w("AdaWidgets", "bad cached $kind list", e)
      null
    }
  }

  fun markets(c: Context): Markets? {
    val s = prefs(c).getString("kind_markets", null) ?: return null
    return try {
      parseMarkets(s)
    } catch (_: Exception) {
      null
    }
  }

  fun parseMarkets(json: String): Markets {
    val o = JSONObject(json)
    val arr = o.getJSONArray("rates")
    val out = ArrayList<Rate>(arr.length())
    for (i in 0 until arr.length()) {
      val j = arr.getJSONObject(i)
      out.add(
        Rate(
          code = j.getString("code"),
          label = j.optString("label", j.getString("code")),
          value = j.getDouble("value"),
          changePct = if (j.isNull("changePct")) null else j.optDouble("changePct"),
        ),
      )
    }
    return Markets(out, o.optBoolean("stale", false), parseIso(o.optString("asOf", "")), o.optString("link", ""))
  }

  fun cursor(c: Context): Int = prefs(c).getInt("cursor", 0)

  fun bumpCursor(c: Context) {
    val p = prefs(c)
    p.edit().putInt("cursor", p.getInt("cursor", 0) + 1).apply()
  }

  fun lang(c: Context): String {
    val raw = config(c).lang ?: Locale.getDefault().language
    return when (raw.take(2).lowercase()) {
      "tr" -> "tr"
      else -> "en"
    }
  }

  fun parseTop(json: String): Top {
    val o = JSONObject(json)
    val arr = o.getJSONArray("items")
    val items = ArrayList<Item>(arr.length())
    for (i in 0 until arr.length()) {
      val j = arr.getJSONObject(i)
      val id = j.getString("id")
      val shortId = j.optString("shortId", id)
      items.add(
        Item(
          id = id,
          shortId = shortId,
          title = j.optString("title", ""),
          source = j.optString("source", ""),
          category = j.optString("category", "gundem"),
          categoryLabel = j.optString("categoryLabel", ""),
          atMs = parseIso(j.optString("at", "")),
          breaking = j.optBoolean("breaking", false),
          image = if (j.isNull("image")) null else j.optString("image").takeIf { it.isNotBlank() },
          link = j.optString("link", "").ifBlank { "ada://story/$shortId" },
        ),
      )
    }
    return Top(parseIso(o.optString("generatedAt", "")), o.optInt("ttl", 900), o.optString("hub", ""), items)
  }

  /** `2026-12-01T10:00:00.000Z` -> epoch ms (java.time needs API 26; the module supports 24). */
  fun parseIso(s: String): Long {
    if (s.length < 19) return 0L
    return try {
      val f = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US)
      f.timeZone = TimeZone.getTimeZone("UTC")
      f.parse(s.substring(0, 19))?.time ?: 0L
    } catch (_: Exception) {
      0L
    }
  }
}

/** UI copy for dynamic text (static labels live in res/values and res/values-tr). tr default, en complete, others -> en. */
object Copy {
  private val tr = mapOf(
    "breaking" to "SON DAKİKA", "now" to "şimdi", "min" to "dk", "hour" to "sa", "day" to "g",
    "empty" to "Haberler yüklenemedi", "emptySub" to "Açmak için dokun", "hub" to "Haber Merkezi",
    "next" to "Sonraki haber", "refresh" to "Yenile", "updated" to "Güncellendi", "top" to "Öne çıkanlar",
    "notifText" to "Güncel haberler", "open" to "Aç",
    "briefing" to "Günün Özeti", "briefingShort" to "Özet", "trending" to "Gündemde", "popular" to "En çok okunanlar",
    "updates" to "Son güncellemeler", "headlines" to "Başlıklar", "markets" to "Piyasalar", "marketsEmpty" to "Piyasa verisi yok",
    "marketsSub" to "Rehber'i açmak için dokun", "stale" to "Veri güncel değil", "asOf" to "Veri saati",
    "loading" to "Haberler yükleniyor", "loadingMarkets" to "Piyasalar yükleniyor", "rising" to "Yükselişte", "readMore" to "Haberi oku",
  )
  private val en = mapOf(
    "breaking" to "BREAKING", "now" to "now", "min" to "m", "hour" to "h", "day" to "d",
    "empty" to "Could not load news", "emptySub" to "Tap to open the app", "hub" to "News Hub",
    "next" to "Next story", "refresh" to "Refresh", "updated" to "Updated", "top" to "Top stories",
    "notifText" to "Latest news", "open" to "Open",
    "briefing" to "Daily brief", "briefingShort" to "Brief", "trending" to "Trending", "popular" to "Most read",
    "updates" to "Latest updates", "headlines" to "Headlines", "markets" to "Markets", "marketsEmpty" to "No market data",
    "marketsSub" to "Tap to open the guide", "stale" to "Data is out of date", "asOf" to "As of",
    "loading" to "Loading news", "loadingMarkets" to "Loading markets", "rising" to "Rising", "readMore" to "Read story",
  )

  fun t(c: Context, key: String): String = (if (Store.lang(c) == "tr") tr else en)[key] ?: key

  fun ago(c: Context, atMs: Long, now: Long = System.currentTimeMillis()): String {
    if (atMs <= 0) return ""
    val s = maxOf(0L, (now - atMs) / 1000)
    if (s < 90) return t(c, "now")
    val m = (s / 60).toInt()
    if (m < 60) return "$m ${t(c, "min")}"
    val h = m / 60
    if (h < 24) return "$h ${t(c, "hour")}"
    return "${h / 24} ${t(c, "day")}"
  }
}
