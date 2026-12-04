package app.financialtool;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;

/**
 * Android closes the app when an update replaces it and does not start it again. If this app
 * handed the APK to the installer ({@link AppUpdatePlugin}), the new version tells the user it is
 * ready and opens on tap. An update by adb or another installer leaves no flag and no notice.
 */
public class UpdateInstalledReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        SharedPreferences prefs = AppUpdatePlugin.prefs(context);
        if (!prefs.getBoolean(AppUpdatePlugin.KEY_PENDING, false)) return;
        prefs.edit().remove(AppUpdatePlugin.KEY_PENDING).apply();
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            Notifications.updated(context, info.versionName);
        } catch (Exception ignored) {
            // The notice is a convenience; the app is installed either way.
        }
    }
}
