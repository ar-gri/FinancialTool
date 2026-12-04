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
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the app alive in the background while a comdirect session is active (`start`/`stop`
 * run `KeepAliveService`) and shows a one-off notification when the session ended (`notify`).
 * The texts come from the web layer, which owns the translations.
 */
@CapacitorPlugin(name = "KeepAlive")
public class KeepAlivePlugin extends Plugin {

    private static final String ALERT_CHANNEL_ID = "signin";
    private static final int ALERT_ID = 2;

    static PendingIntent openAppIntent(Context context) {
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private boolean canNotify() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
            || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!canNotify() && getActivity() != null) {
            // Android stops showing the dialog after repeated denials. Without the permission the service still runs; only its notification stays hidden.
            getActivity().requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0);
        }
        Intent intent = new Intent(getContext(), KeepAliveService.class);
        intent.putExtra("title", call.getString("title"));
        intent.putExtra("text", call.getString("text"));
        try {
            ContextCompat.startForegroundService(getContext(), intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("The background service could not start.", e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        call.resolve();
    }

    @PluginMethod
    public void notify(PluginCall call) {
        if (!canNotify()) {
            call.resolve();
            return;
        }
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                new NotificationChannel(ALERT_CHANNEL_ID, "comdirect sign-in", NotificationManager.IMPORTANCE_DEFAULT)
            );
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(getContext(), ALERT_CHANNEL_ID)
            : new Notification.Builder(getContext());
        manager.notify(
            ALERT_ID,
            builder
                .setSmallIcon(getContext().getApplicationInfo().icon)
                .setContentTitle(call.getString("title", "Kakeibo"))
                .setContentText(call.getString("text", ""))
                .setAutoCancel(true)
                .setContentIntent(openAppIntent(getContext()))
                .build()
        );
        call.resolve();
    }
}
