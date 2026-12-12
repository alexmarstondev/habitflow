package app.zentra;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import android.webkit.CookieManager;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Home-screen widget showing today's habit progress (Duolingo/GitHub style).
 *
 * Two data paths feed one store:
 *  - the WebView pushes fresh numbers on every dashboard load
 *    ({@code ZentraAndroid.updateWidget} → {@link #push});
 *  - the system re-queries every 30 minutes ({@code updatePeriodMillis}) and
 *    this provider re-reads {@code /api/dashboard} with the session cookie the
 *    WebView already stored, so the widget keeps working while the app is closed.
 *
 * When neither path has data (fresh install, offline, expired session) the
 * widget shows a friendly hint instead of fabricated numbers.
 */
public class ZentraWidgetProvider extends AppWidgetProvider {

    private static final String TAG = "ZentraWidget";
    private static final String PREFS = "zentra_widget";
    private static final String APP_URL = "https://zentraa.up.railway.app/";
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        render(context, widgetIds);
        fetch(context);
    }

    /** Called from the WebView bridge whenever a fresh dashboard lands. */
    static void push(Context context, int completed, int total) {
        store(context, completed, total);
        render(context, widgetIds(context));
    }

    private static int[] widgetIds(Context context) {
        return AppWidgetManager.getInstance(context)
                .getAppWidgetIds(new ComponentName(context, ZentraWidgetProvider.class));
    }

    private static void store(Context context, int completed, int total) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putBoolean("has", true)
                .putInt("completed", completed)
                .putInt("total", total)
                .apply();
    }

    /** Background refresh using the session cookie the WebView persists. */
    private static void fetch(Context context) {
        final int[] ids = widgetIds(context);
        if (ids.length == 0) return;
        final Context app = context.getApplicationContext();
        IO.execute(() -> {
            HttpURLConnection connection = null;
            try {
                String cookie = CookieManager.getInstance().getCookie(APP_URL);
                if (cookie == null) return; // never signed in — keep last state
                connection = (HttpURLConnection) new URL(APP_URL + "api/dashboard").openConnection();
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(10000);
                connection.setRequestProperty("Cookie", cookie);
                if (connection.getResponseCode() != 200) return;
                JSONObject stats = new JSONObject(readAll(connection.getInputStream()))
                        .getJSONObject("stats");
                store(app, stats.getInt("completed_habits"), stats.getInt("total_habits"));
                render(app, ids);
            } catch (Throwable failure) {
                // Offline or backend unreachable: the widget keeps its last
                // known numbers rather than clearing them.
                Log.w(TAG, "widget refresh failed", failure);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static void render(Context context, int[] widgetIds) {
        if (widgetIds == null || widgetIds.length == 0) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean hasData = prefs.getBoolean("has", false);
        int completed = prefs.getInt("completed", 0);
        int total = prefs.getInt("total", 0);
        int percent = total > 0 ? Math.min(100, Math.round(completed * 100f / total)) : 0;

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_zentra);
        if (hasData) {
            views.setTextViewText(R.id.widget_count, completed + " / " + total);
            views.setTextViewText(R.id.widget_percent, percent + "%");
        } else {
            views.setTextViewText(R.id.widget_count, "زنترا را باز کن");
            views.setTextViewText(R.id.widget_percent, "");
        }
        views.setProgressBar(R.id.widget_bar, 100, hasData ? percent : 0, false);

        Intent open = new Intent(context, MainActivity.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        views.setOnClickPendingIntent(R.id.widget_root,
                PendingIntent.getActivity(context, 0, open, flags));
        AppWidgetManager.getInstance(context).updateAppWidget(widgetIds, views);
    }

    private static String readAll(InputStream stream) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = stream.read(buffer)) != -1) out.write(buffer, 0, read);
        return out.toString(StandardCharsets.UTF_8.name());
    }
}
