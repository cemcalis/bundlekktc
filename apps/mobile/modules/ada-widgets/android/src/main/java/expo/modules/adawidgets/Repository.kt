package expo.modules.adawidgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/** Fetches /v1/widget/top and the small thumbnails, caches both on disk, then repaints every surface. */
object Repository {
  private const val MAX_ITEMS = 6
  private const val THUMB_PX = 320

  private fun open(url: String): HttpURLConnection {
    val c = URL(url).openConnection() as HttpURLConnection
    c.connectTimeout = 8_000
    c.readTimeout = 10_000
    c.setRequestProperty("Accept", "application/json")
    c.setRequestProperty("User-Agent", "AdaWidget/1")
    return c
  }

  private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

  fun thumbFile(c: Context, url: String): File {
    val dir = File(c.cacheDir, "ada-widget").apply { mkdirs() }
    val h = MessageDigest.getInstance("SHA-1").digest(url.toByteArray()).joinToString("") { "%02x".format(it) }.take(20)
    return File(dir, "${h}_t.jpg")
  }

  fun thumb(c: Context, url: String?): Bitmap? {
    if (url == null) return null
    val f = thumbFile(c, url)
    return if (f.exists()) BitmapFactory.decodeFile(f.path) else null
  }

  /** Query per kind: tiny payloads, thumbnails only where a layout shows them (top, popular). */
  private fun query(kind: String, lang: String, district: String?): String {
    val q = StringBuilder("?kind=$kind&lang=${enc(lang)}")
    when (kind) {
      Kind.TOP -> q.append("&n=$MAX_ITEMS&img=1")
      Kind.POPULAR -> q.append("&n=5&img=1")
      Kind.TRENDING -> q.append("&n=3&img=0")
      Kind.UPDATES -> q.append("&n=5&img=0")
      Kind.MARKETS -> {}
    }
    if (kind != Kind.MARKETS) district?.let { q.append("&district=").append(enc(it)) }
    return q.toString()
  }

  /** One conditional GET (If-None-Match). 304 only touches the timestamp. Returns true when the data is current. */
  private fun fetchKind(ctx: Context, base: String, kind: String, cfg: Config, fresh: MutableList<Top>): Boolean {
    val conn = open("$base/v1/widget/top${query(kind, Store.lang(ctx), cfg.district)}")
    try {
      Store.etag(ctx, kind)?.let { conn.setRequestProperty("If-None-Match", it) }
      when (conn.responseCode) {
        304 -> {
          Store.touch(ctx, kind)
          if (kind != Kind.MARKETS) Store.list(ctx, kind)?.let { fresh.add(it) } // thumbnails missing from an earlier run
          return true
        }
        200 -> {
          val body = conn.inputStream.bufferedReader().use { it.readText() }
          if (kind == Kind.MARKETS) {
            Store.parseMarkets(body)
            Store.saveKind(ctx, kind, body)
          } else {
            val top = Store.parseTop(body)
            if (top.items.isEmpty()) return false
            Store.saveKind(ctx, kind, body)
            fresh.add(top)
          }
          Store.saveEtag(ctx, kind, conn.getHeaderField("ETag"))
          return true
        }
      }
    } finally {
      conn.disconnect()
    }
    return false
  }

  /**
   * Blocking. Returns true when the `top` list is current. Repaints twice: right after the JSON is stored (text is
   * what matters, a slow image host must not hold it back), then again once the thumbnails are on disk.
   */
  fun refresh(c: Context): Boolean {
    val ctx = c.applicationContext
    val cfg = Store.config(ctx)
    var ok = false
    val base = cfg.apiUrl
    val fresh = ArrayList<Top>()
    if (base != null) {
      for (kind in Surfaces.activeKinds(ctx)) {
        try {
          val good = fetchKind(ctx, base, kind, cfg, fresh)
          if (kind == Kind.TOP) ok = good
        } catch (_: Exception) {
          // offline or API down: keep the cached copy of this kind
        }
      }
    }
    Surfaces.repaint(ctx)
    if (fresh.isNotEmpty() && downloadThumbs(ctx, fresh)) Surfaces.repaint(ctx)
    return ok
  }

  /** Returns true when at least one new thumbnail was written. */
  private fun downloadThumbs(c: Context, lists: List<Top>): Boolean {
    val urls = lists.flatMap { l -> l.items.mapNotNull { it.image } }.distinct().filter { !thumbFile(c, it).exists() }
    val wrote = AtomicBoolean(false)
    if (urls.isNotEmpty()) {
      val pool = Executors.newFixedThreadPool(4)
      for (url in urls) {
        pool.execute {
          try {
            val conn = open(url)
            if (conn.responseCode == 200) {
              val bytes = conn.inputStream.use { s -> s.readBytes() }
              val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
              BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
              val opts = BitmapFactory.Options().apply {
                inSampleSize = maxOf(1, minOf(bounds.outWidth, bounds.outHeight) / THUMB_PX)
              }
              val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
              if (bmp != null) {
                thumbFile(c, url).outputStream().use { o -> bmp.compress(Bitmap.CompressFormat.JPEG, 80, o) }
                wrote.set(true)
              }
            }
            conn.disconnect()
          } catch (_: Exception) {
          }
        }
      }
      pool.shutdown()
      pool.awaitTermination(20, TimeUnit.SECONDS)
    }
    // keep the cache small: drop thumbnails untouched for 3 days
    File(c.cacheDir, "ada-widget").listFiles()?.forEach {
      if (System.currentTimeMillis() - it.lastModified() > 3 * 86_400_000L) it.delete()
    }
    return wrote.get()
  }
}
