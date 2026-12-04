package app.financialtool;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import com.whitestein.securestorage.PasswordStorageHelper;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Foreground service with a persistent notification that keeps the comdirect session alive in
 * the background. It has two modes:
 *
 * <ul>
 *   <li>Web mode (the default): the app's WebView is alive and its timer does the work; the
 *       service only keeps the process running.
 *   <li>Native mode: the user swiped the app away, which destroys the WebView. {@link
 *       SessionRefresher} then refreshes the session from an alarm every eight minutes (Doze lets an app's idle alarms fire about every nine minutes at best, so this leaves no gap) until the
 *       30 days end or the bank refuses the session. The plugin's `start` (the app opened again)
 *       switches back to web mode after any running refresh finished, so only one side refreshes.
 * </ul>
 *
 * The type is `specialUse` because `dataSync` services are stopped by Android 15 after six hours.
 */
public class KeepAliveService extends Service {

    static final String CHANNEL_ID = "keepalive";
    static final String ACTION_TICK = "app.financialtool.KEEP_ALIVE_TICK";
    /** Held while a native refresh runs; the plugin waits for it before handing over to the web layer. */
    static final Object LOCK = new Object();
    /** Set by the plugin before it starts the service, read on the alarm thread. */
    static volatile boolean nativeMode = false;
    /** False in a fresh process, where a leftover alarm must not leave a service without notification. */
    private static volatile boolean foreground = false;

    private static final int NOTIFICATION_ID = 1;
    private static final long INTERVAL_MS = 8 * 60 * 1000;
    private static final long RETRY_MS = 3 * 60 * 1000;
    private static final long FIRST_TICK_MS = 60 * 1000;
    private static final long WAKE_LOCK_MS = 2 * 60 * 1000;

    private String signInTitle;
    private String signInText;
    private ExecutorService executor;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_TICK.equals(intent.getAction())) {
            if (!foreground) stopSelf();
            else if (nativeMode) runTick();
            return START_NOT_STICKY;
        }
        nativeMode = false;
        cancelAlarm();
        String title = intent != null ? intent.getStringExtra("title") : null;
        String text = intent != null ? intent.getStringExtra("text") : null;
        signInTitle = intent != null ? intent.getStringExtra("signInTitle") : null;
        signInText = intent != null ? intent.getStringExtra("signInText") : null;
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
            new NotificationChannel(CHANNEL_ID, "comdirect sync", NotificationManager.IMPORTANCE_LOW)
        );
        Notification notification = new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(title != null ? title : "Kakeibo")
            .setContentText(text != null ? text : "")
            .setOngoing(true)
            .setContentIntent(Notifications.openAppIntent(this))
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        foreground = true;
        // Not sticky: a restart after the system killed the process would not know the texts or the mode.
        return START_NOT_STICKY;
    }

    /** The WebView is gone with the task: from here the native refresh keeps the session alive. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        nativeMode = true;
        schedule(FIRST_TICK_MS);
    }

    @Override
    public void onDestroy() {
        nativeMode = false;
        foreground = false;
        cancelAlarm();
        if (executor != null) executor.shutdownNow();
    }

    private void runTick() {
        if (executor == null) executor = Executors.newSingleThreadExecutor();
        PowerManager.WakeLock wakeLock = getSystemService(PowerManager.class)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "app.financialtool:keepalive");
        wakeLock.acquire(WAKE_LOCK_MS);
        executor.execute(() -> {
            SessionRefresher.Result result;
            try {
                synchronized (LOCK) {
                    // The app may have opened again while this task waited for the lock.
                    if (!nativeMode) return;
                    result = refresher().tick();
                }
            } catch (RuntimeException e) {
                result = SessionRefresher.Result.RETRY;
            } finally {
                if (wakeLock.isHeld()) wakeLock.release();
            }
            if (!nativeMode) return;
            if (result == SessionRefresher.Result.ENDED) {
                Notifications.signIn(this, signInTitle, signInText);
                stopSelf();
            } else {
                schedule(result == SessionRefresher.Result.OK ? INTERVAL_MS : RETRY_MS);
            }
        });
    }

    private SessionRefresher refresher() {
        PasswordStorageHelper helper = new PasswordStorageHelper(getApplicationContext());
        SessionRefresher.Store store = new SessionRefresher.Store() {
            @Override
            public String get(String key) {
                byte[] data = helper.getData(key);
                return data == null ? null : new String(data, StandardCharsets.UTF_8);
            }

            @Override
            public void set(String key, String value) {
                helper.setData(key, value.getBytes(StandardCharsets.UTF_8));
            }
        };
        return new SessionRefresher(store, new UrlConnectionHttp(), System::currentTimeMillis);
    }

    /** Inexact on purpose: `setAndAllowWhileIdle` needs no special permission and still fires in Doze. */
    private void schedule(long delayMs) {
        getSystemService(AlarmManager.class).setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            System.currentTimeMillis() + delayMs,
            tickIntent()
        );
    }

    private void cancelAlarm() {
        getSystemService(AlarmManager.class).cancel(tickIntent());
    }

    private PendingIntent tickIntent() {
        Intent tick = new Intent(this, KeepAliveService.class).setAction(ACTION_TICK);
        return PendingIntent.getService(this, 1, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    /** Plain HTTPS with timeouts; the body is read only to parse a token answer and never logged. */
    private static class UrlConnectionHttp implements SessionRefresher.Http {

        private static final int TIMEOUT_MS = 20_000;

        @Override
        public SessionRefresher.Response post(String url, String form) throws IOException {
            HttpURLConnection connection = open(url, "POST");
            connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            connection.setDoOutput(true);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(form.getBytes(StandardCharsets.UTF_8));
            }
            return read(connection);
        }

        @Override
        public SessionRefresher.Response get(String url, Map<String, String> headers) throws IOException {
            HttpURLConnection connection = open(url, "GET");
            for (Map.Entry<String, String> header : headers.entrySet()) {
                connection.setRequestProperty(header.getKey(), header.getValue());
            }
            return read(connection);
        }

        private static HttpURLConnection open(String url, String method) throws IOException {
            HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestProperty("Accept", "application/json");
            return connection;
        }

        private static SessionRefresher.Response read(HttpURLConnection connection) throws IOException {
            try {
                int status = connection.getResponseCode();
                InputStream stream = status >= 200 && status < 300 ? connection.getInputStream() : null;
                StringBuilder body = new StringBuilder();
                if (stream != null) {
                    try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                        char[] buffer = new char[4096];
                        int count;
                        while ((count = reader.read(buffer)) != -1 && body.length() < 1_000_000) body.append(buffer, 0, count);
                    }
                }
                return new SessionRefresher.Response(status, body.toString());
            } finally {
                connection.disconnect();
            }
        }
    }
}
