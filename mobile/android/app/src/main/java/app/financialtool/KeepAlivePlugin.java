package app.financialtool;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Keeps the app alive in the background while a comdirect session is active (`start`/`stop`
 * run `KeepAliveService`) and shows a one-off notification when the session ended (`notify`).
 * The texts come from the web layer, which owns the translations. After the user swipes the app
 * away the service keeps the session alive natively; `start` hands that work back to the web
 * layer when the app opens again.
 */
@CapacitorPlugin(name = "KeepAlive")
public class KeepAlivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        if (!Notifications.canNotify(getContext()) && getActivity() != null) {
            // Android stops showing the dialog after repeated denials. Without the permission the service still runs; only its notification stays hidden.
            getActivity().requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 0);
        }
        Intent intent = new Intent(getContext(), KeepAliveService.class);
        intent.putExtra("title", call.getString("title"));
        intent.putExtra("text", call.getString("text"));
        intent.putExtra("signInTitle", call.getString("signInTitle"));
        intent.putExtra("signInText", call.getString("signInText"));
        try {
            // Wait for a native refresh that is still running, so the web layer never refreshes at the same time.
            synchronized (KeepAliveService.LOCK) {
                KeepAliveService.nativeMode = false;
            }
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
        Notifications.signIn(getContext(), call.getString("title", "Kakeibo"), call.getString("text", ""));
        call.resolve();
    }
}
