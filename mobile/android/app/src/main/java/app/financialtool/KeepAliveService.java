package app.financialtool;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Foreground service with a persistent notification. It does no work itself: it keeps the app
 * process alive so the web layer's timer can refresh the comdirect session while the app is in
 * the background. The type is `specialUse` because `dataSync` services are stopped by Android 15
 * after six hours, far short of the 30-day session.
 */
public class KeepAliveService extends Service {

    static final String CHANNEL_ID = "keepalive";
    private static final int NOTIFICATION_ID = 1;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent != null ? intent.getStringExtra("title") : null;
        String text = intent != null ? intent.getStringExtra("text") : null;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                new NotificationChannel(CHANNEL_ID, "comdirect sync", NotificationManager.IMPORTANCE_LOW)
            );
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);
        Notification notification = builder
            .setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(title != null ? title : "Kakeibo")
            .setContentText(text != null ? text : "")
            .setOngoing(true)
            .setContentIntent(KeepAlivePlugin.openAppIntent(this))
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        // Not sticky: after the system kills the process the web layer is gone too, and the
        // next app start decides whether a session is still active.
        return START_NOT_STICKY;
    }

    /** Swiping the app away destroys the WebView and its timer, so the service has nothing left to keep alive. */
    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
