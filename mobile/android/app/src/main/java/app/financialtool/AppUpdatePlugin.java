package app.financialtool;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Reports the installed version and installs a release APK from GitHub. Android never installs
 * silently: the system installer asks the user to confirm. It accepts the update only because the
 * APK carries the same signature as the installed app.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    /** Only release assets of this repository are downloaded, whatever the web layer passes. */
    private static final String[] ALLOWED_PATH = {"ar-gri", "FinancialTool", "releases", "download"};
    private static final int TIMEOUT_MS = 30_000;
    private static final long MAX_BYTES = 200L * 1024 * 1024;
    private static final String PREFS = "app_update";
    /** Set when this app opens the installer; {@link UpdateInstalledReceiver} reads and clears it. */
    static final String KEY_PENDING = "installer_opened";

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void getVersion(PluginCall call) {
        // A launch means the last installer run ended without replacing the app (cancelled or failed).
        prefs(getContext()).edit().remove(KEY_PENDING).apply();
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("version", info.versionName);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("The installed version could not be read.", e);
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (!isReleaseAsset(url)) {
            call.reject("The update address is not a release of this app.", "BAD_URL");
            return;
        }
        if (!getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            call.reject("Allow installing updates from this app, then try again.", "PERMISSION");
            return;
        }
        // The download blocks, so it runs off the plugin's bridge thread.
        new Thread(() -> {
            try {
                File apk = download(url);
                Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apk
                );
                Intent installer = new Intent(Intent.ACTION_VIEW);
                installer.setDataAndType(uri, "application/vnd.android.package-archive");
                installer.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                prefs(getContext()).edit().putBoolean(KEY_PENDING, true).apply();
                getContext().startActivity(installer);
                call.resolve();
            } catch (Exception e) {
                call.reject("The update could not be downloaded.", "DOWNLOAD", e);
            }
        }).start();
    }

    /** https, host github.com, path /ar-gri/FinancialTool/releases/download/<tag>/<file> with no dot or empty segments. */
    static boolean isReleaseAsset(String url) {
        if (url == null) return false;
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) || !"github.com".equals(uri.getHost())) return false;
        if (uri.getPort() != -1 || uri.getUserInfo() != null) return false;
        java.util.List<String> segments = uri.getPathSegments();
        if (segments.size() != ALLOWED_PATH.length + 2) return false;
        for (int i = 0; i < segments.size(); i++) {
            String segment = segments.get(i);
            if (segment.isEmpty() || segment.startsWith(".") || segment.contains("%") || segment.contains("\\")) return false;
            if (i < ALLOWED_PATH.length && !ALLOWED_PATH[i].equals(segment)) return false;
        }
        return true;
    }

    private File download(String url) throws IOException {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("No cache folder");
        File target = new File(dir, "update.apk");
        // A previous update that was cancelled or finished is not needed any more.
        if (target.exists() && !target.delete()) throw new IOException("Old update not removable");
        File partial = new File(dir, "update.apk.part");
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        try {
            // GitHub answers with a redirect to its asset host; HttpURLConnection follows https to https.
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) {
                throw new IOException("HTTP " + connection.getResponseCode());
            }
            long total = 0;
            try (
                InputStream in = connection.getInputStream();
                OutputStream out = new FileOutputStream(partial)
            ) {
                byte[] buffer = new byte[16 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    total += read;
                    if (total > MAX_BYTES) throw new IOException("Download too large");
                    out.write(buffer, 0, read);
                }
            }
        } finally {
            connection.disconnect();
        }
        if (!partial.renameTo(target)) throw new IOException("Update not saved");
        return target;
    }
}
