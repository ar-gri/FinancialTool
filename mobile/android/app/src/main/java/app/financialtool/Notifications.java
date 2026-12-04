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

/** The notifications of the app: the comdirect session ended (plugin and service) and the app was updated (receiver). */
final class Notifications {

    private static final String ALERT_CHANNEL_ID = "signin";
    private static final int ALERT_ID = 2;
    private static final String UPDATE_CHANNEL_ID = "update";
    private static final int UPDATE_ID = 3;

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

    /** Tells the user the app was updated and opens it on tap. Silently does nothing without the notification permission. */
    static void updated(Context context, String version) {
        if (!canNotify(context)) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(
            new NotificationChannel(
                UPDATE_CHANNEL_ID,
                context.getString(R.string.update_channel),
                NotificationManager.IMPORTANCE_DEFAULT
            )
        );
        Notification notification = new Notification.Builder(context, UPDATE_CHANNEL_ID)
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle(context.getString(R.string.update_done_title))
            .setContentText(context.getString(R.string.update_done_text, version))
            .setAutoCancel(true)
            .setContentIntent(openAppIntent(context))
            .build();
        manager.notify(UPDATE_ID, notification);
    }
}
