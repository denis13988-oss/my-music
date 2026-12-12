package app.mymusic;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

/** Синхронизация сама по себе: раз в час, когда телефон в Wi-Fi (без мобильного трафика). */
public class SyncJob extends JobService {
    static final int ID = 7101;

    static void schedule(Context c, boolean on) {
        try {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (js == null) return;
            if (!on) { js.cancel(ID); return; }
            if (js.getPendingJob(ID) != null) return;
            js.schedule(new JobInfo.Builder(ID, new ComponentName(c, SyncJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED)
                    .setPeriodic(60 * 60 * 1000L)
                    .setPersisted(false)
                    .build());
        } catch (Exception ignored) { }
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        Crash.install(this);
        new Thread(() -> {
            try {
                if (Conn.paired(this) && Sync.cfg(this).optBoolean("auto", true)) Sync.run(getApplicationContext(), false);
            } catch (Throwable t) {
                Crash.note(t);
            } finally {
                jobFinished(p, false);
            }
        }, "mm-sync-job").start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        Sync.cancel();
        return true;
    }
}
