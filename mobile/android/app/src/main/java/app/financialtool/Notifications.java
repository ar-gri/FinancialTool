package app.financialtool;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

/** The notification that tells the user the comdirect session ended, shared by the plugin and the service. */
final class Notifications {

    private static final String ALERT_CHANNEL_ID = "signin";
    private static final int ALERT_ID = 2;

    private Notifications() {}

    static PendingIntent openAppIntent(Context context) {
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static boolean canNotify(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    /** Opens the app on tap. Silently does nothing without the notification permission. */
    static void signIn(Context context, String title, String text) {
        if (!canNotify(context)) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
            new NotificationChannel(ALERT_CHANNEL_ID, "comdirect sign-in", NotificationManager.IMPORTANCE_DEFAULT)
        );
        Notification notification = new Notification.Builder(context, ALERT_CHANNEL_ID)
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle(title != null ? title : "Kakeibo")
            .setContentText(text != null ? text : "")
            .setAutoCancel(true)
            .setContentIntent(openAppIntent(context))
            .build();
        manager.notify(ALERT_ID, notification);
    }
}
