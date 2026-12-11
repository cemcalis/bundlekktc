package expo.modules.adawidgets

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class RefreshWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
  override fun doWork(): Result {
    Repository.refresh(applicationContext)
    return Result.success() // never back off: the next period (15 min) is the retry
  }
}

object Scheduler {
  private const val PERIODIC = "ada-widget-refresh"
  private const val ONCE = "ada-widget-refresh-now"
  private val online = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

  /** Every 15 minutes (the WorkManager minimum), only with a network, kept across app updates and reboots. */
  fun schedule(c: Context) {
    val req = PeriodicWorkRequestBuilder<RefreshWorker>(15, TimeUnit.MINUTES).setConstraints(online).build()
    WorkManager.getInstance(c.applicationContext)
      .enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, req)
  }

  fun refreshNow(c: Context) {
    val req = OneTimeWorkRequestBuilder<RefreshWorker>().setConstraints(online).build()
    WorkManager.getInstance(c.applicationContext).enqueueUniqueWork(ONCE, ExistingWorkPolicy.KEEP, req)
  }

  fun cancelIfUnused(c: Context) {
    if (Surfaces.widgetCount(c) == 0 && !Store.config(c).hubNotification) {
      WorkManager.getInstance(c.applicationContext).cancelUniqueWork(PERIODIC)
    }
  }
}
