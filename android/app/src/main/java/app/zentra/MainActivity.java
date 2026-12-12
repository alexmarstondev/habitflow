package app.zentra;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Zentra's Android application shell.
 *
 * One UI is served by the React/FastAPI product. This activity supplies native
 * sign-in, notifications, deep links, file handling and — critically — a visible
 * recovery screen when the web application cannot be loaded. Startup never
 * silently ends on a blank page or an indefinite splash.
 */
public class MainActivity extends Activity {

    private static final String TAG = "Zentra";
    private static final String APP_HOST = "zentraa.up.railway.app";
    private static final String APP_URL = "https://" + APP_HOST + "/";
    private static final String TOKEN_ENDPOINT = APP_URL + "api/auth/google/token";
    private static final String SESSION_COOKIE = "habitflow_session";

    private static final String CHANNEL_HABITS = "zentra_habits";
    private static final String CHANNEL_FOCUS = "zentra_focus";
    private static final String CHANNEL_ACHIEVEMENTS = "zentra_achievements";
    private static final int NOTIFICATION_PERMISSION_REQUEST = 42;
    private static final int FILE_CHOOSER_REQUEST = 43;
    private static final long LOAD_TIMEOUT_MS = 25000L;

    private WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private Runnable loadTimeout;
    private ValueCallback<Uri[]> filePathCallback;
    private int notificationId = 100;
    private boolean pageFinished = false;
    private boolean errorShown = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        installCrashLogger();
        super.onCreate(savedInstanceState);
        Log.i(TAG, "onCreate");
        try {
            createNotificationChannelsSafely();

            web = new WebView(this);
            WebSettings settings = web.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setSupportMultipleWindows(false);
            settings.setUserAgentString(settings.getUserAgentString() + " ZentraApp/1.1");

            CookieManager cookies = CookieManager.getInstance();
            cookies.setAcceptCookie(true);
            cookies.setAcceptThirdPartyCookies(web, true);

            web.addJavascriptInterface(new NativeBridge(), "ZentraAndroid");
            web.setWebViewClient(new ZentraWebViewClient());
            web.setWebChromeClient(new ZentraChromeClient());
            web.setDownloadListener((url, userAgent, disposition, mime, length) ->
                    download(url, userAgent, mime));

            // Attach before loading: a detached WebView can fail to paint on some
            // OEM builds, which reads as a blank screen after the splash.
            FrameLayout root = new FrameLayout(this);
            root.addView(web, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            setContentView(root);

            String target = targetUrl(getIntent());
            Log.i(TAG, "Loading " + target);
            if (!isOnline()) {
                showError("اتصال اینترنت برقرار نیست", "اتصال را بررسی و دوباره تلاش کن.");
            } else {
                startLoadTimeout();
                web.loadUrl(target);
            }
        } catch (Throwable failure) {
            Log.e(TAG, "Startup failed", failure);
            showError("برنامه نتوانست شروع شود",
                    failure.getMessage() == null ? "خطای داخلی" : failure.getMessage());
        }
    }

    /* ---------------- startup diagnostics & recovery ---------------- */

    private void installCrashLogger() {
        Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            Log.e(TAG, "Uncaught exception on " + thread.getName(), error);
            if (previous != null) previous.uncaughtException(thread, error);
        });
    }

    private boolean isOnline() {
        ConnectivityManager manager =
                (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return true;
        NetworkCapabilities caps = manager.getNetworkCapabilities(manager.getActiveNetwork());
        return caps != null && (
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                        || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
    }

    private void startLoadTimeout() {
        cancelLoadTimeout();
        loadTimeout = () -> {
            if (!pageFinished && !errorShown) {
                Log.w(TAG, "Web load timed out");
                showError("بارگذاری خیلی طول کشید", "اتصال را بررسی و دوباره تلاش کن.");
            }
        };
        main.postDelayed(loadTimeout, LOAD_TIMEOUT_MS);
    }

    private void cancelLoadTimeout() {
        if (loadTimeout != null) {
            main.removeCallbacks(loadTimeout);
            loadTimeout = null;
        }
    }

    private void showError(String title, String detail) {
        main.post(() -> {
            cancelLoadTimeout();
            errorShown = true;
            Log.w(TAG, "Showing recovery UI: " + title);

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER);
            box.setBackgroundColor(Color.parseColor("#0A0A0C"));
            int pad = 64;
            box.setPadding(pad, pad, pad, pad);

            TextView heading = new TextView(this);
            heading.setText(title);
            heading.setTextColor(Color.WHITE);
            heading.setTextSize(20);
            heading.setGravity(Gravity.CENTER);
            box.addView(heading);

            TextView body = new TextView(this);
            body.setText(detail == null ? "" : detail);
            body.setTextColor(Color.parseColor("#B9B9C0"));
            body.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams bodyParams =
                    new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            bodyParams.topMargin = 24;
            box.addView(body, bodyParams);

            Button retry = new Button(this);
            retry.setText("تلاش دوباره");
            LinearLayout.LayoutParams retryParams =
                    new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                            ViewGroup.LayoutParams.WRAP_CONTENT);
            retryParams.topMargin = 32;
            retry.setOnClickListener(view -> {
                Log.i(TAG, "Retry requested");
                recreate();
            });
            box.addView(retry, retryParams);
            setContentView(box);
        });
    }

    /* ---------------- deep links ---------------- */

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (web != null && intent.getData() != null) {
            Log.i(TAG, "Deep link: " + intent.getData());
            web.loadUrl(targetUrl(intent));
        }
    }

    /** Only our own host and our own scheme are ever loaded — no open redirects. */
    private static String targetUrl(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null) return APP_URL;
        String scheme = data.getScheme();
        if ("https".equalsIgnoreCase(scheme) && APP_HOST.equalsIgnoreCase(data.getHost())) {
            String path = data.getPath();
            if (path == null || path.isEmpty() || "/".equals(path)) return APP_URL;
            return "https://" + APP_HOST + path
                    + (data.getQuery() == null ? "" : "?" + data.getQuery());
        }
        if ("zentra".equalsIgnoreCase(scheme) && "app".equalsIgnoreCase(data.getHost())) {
            String path = data.getPath();
            String suffix = (path == null || path.isEmpty()) ? "" : path.replaceFirst("^/", "");
            return APP_URL + suffix + (data.getQuery() == null ? "" : "?" + data.getQuery());
        }
        return APP_URL;
    }

    /* ---------------- native bridge ---------------- */

    /** Contract with frontend/src/lib/native.ts. */
    private final class NativeBridge {
        @JavascriptInterface
        public void signInWithGoogle() {
            runOnUiThread(MainActivity.this::beginGoogleSignIn);
        }

        /** Permission-respecting local notification driven by a real app event. */
        @JavascriptInterface
        public void notify(String channel, String title, String body) {
            final String id = switch (channel == null ? "" : channel) {
                case "focus" -> CHANNEL_FOCUS;
                case "achievements" -> CHANNEL_ACHIEVEMENTS;
                default -> CHANNEL_HABITS;
            };
            runOnUiThread(() -> showNotification(id, title, body));
        }

        /** Fresh dashboard numbers → home-screen widget. */
        @JavascriptInterface
        public void updateWidget(int completed, int total) {
            ZentraWidgetProvider.push(getApplicationContext(), completed, total);
        }
    }

    /* ---------------- notifications ---------------- */

    private void createNotificationChannelsSafely() {
        try {
            createNotificationChannels();
        } catch (Throwable failure) {
            Log.w(TAG, "Notification channels unavailable", failure);
        }
    }

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        createChannel(manager, CHANNEL_HABITS, "عادت‌ها", "یادآوری عادت‌های امروز");
        createChannel(manager, CHANNEL_FOCUS, "تمرکز", "پایان جلسه و یادآوری تمرکز");
        createChannel(manager, CHANNEL_ACHIEVEMENTS, "دستاوردها", "باز شدن مراحل و دستاوردها");
    }

    private static void createChannel(NotificationManager manager, String id,
                                      String name, String description) {
        NotificationChannel channel =
                new NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(description);
        manager.createNotificationChannel(channel);
    }

    private void showNotification(String channelId, String title, String body) {
        try {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},
                        NOTIFICATION_PERMISSION_REQUEST);
                return;
            }
            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(this, channelId)
                    : new Notification.Builder(this);
            Notification notification = builder
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle(title == null ? "Zentra" : title)
                    .setContentText(body == null ? "" : body)
                    .setAutoCancel(true)
                    .build();
            manager.notify(notificationId++, notification);
        } catch (Throwable failure) {
            Log.w(TAG, "Could not post notification", failure);
        }
    }

    /* ---------------- Google sign-in ---------------- */

    private void beginGoogleSignIn() {
        String clientId = BuildConfig.GOOGLE_SERVER_CLIENT_ID;
        if (clientId == null || clientId.isEmpty()) {
            nativeError("ورود با گوگل در این نسخه پیکربندی نشده است.");
            return;
        }
        GetGoogleIdOption option = new GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(clientId)
                .setAutoSelectEnabled(false)
                .build();
        GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(option)
                .build();
        try {
            CredentialManager.create(this).getCredentialAsync(
                    this, request, null, io,
                    new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                        @Override
                        public void onResult(GetCredentialResponse result) {
                            handleCredential(result.getCredential());
                        }

                        @Override
                        public void onError(GetCredentialException error) {
                            Log.w(TAG, "Credential Manager failed", error);
                            nativeError("ورود با گوگل انجام نشد.");
                        }
                    });
        } catch (Throwable failure) {
            Log.e(TAG, "Credential Manager unavailable", failure);
            nativeError("ورود با گوگل در این دستگاه در دسترس نیست.");
        }
    }

    private void handleCredential(Credential credential) {
        try {
            if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                    .equals(credential.getType())) {
                nativeError("ورود با گوگل انجام نشد.");
                return;
            }
            GoogleIdTokenCredential googleId =
                    GoogleIdTokenCredential.createFrom(credential.getData());
            exchangeToken(googleId.getIdToken());
        } catch (Exception error) {
            Log.e(TAG, "Google credential parsing failed", error);
            nativeError("ورود با گوگل انجام نشد.");
        }
    }

    private void exchangeToken(String idToken) {
        io.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(TOKEN_ENDPOINT).openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(15000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setRequestProperty("Accept", "application/json");
                byte[] body = new JSONObject()
                        .put("id_token", idToken)
                        .toString()
                        .getBytes(StandardCharsets.UTF_8);
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(body);
                }
                int status = connection.getResponseCode();
                String cookie = sessionCookie(connection.getHeaderFields());
                if (status == 200 && cookie != null) {
                    final String session = cookie;
                    runOnUiThread(() -> {
                        CookieManager.getInstance().setCookie(APP_URL, session);
                        CookieManager.getInstance().flush();
                        pageFinished = false;
                        errorShown = false;
                        startLoadTimeout();
                        web.loadUrl(APP_URL + "?auth=google");
                    });
                } else {
                    Log.w(TAG, "Token exchange returned " + status);
                    nativeError("ورود با گوگل انجام نشد.");
                }
            } catch (Exception error) {
                Log.e(TAG, "Token exchange failed", error);
                nativeError("ورود با گوگل انجام نشد.");
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static String sessionCookie(Map<String, List<String>> headers) {
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (entry.getKey() == null
                    || !entry.getKey().equalsIgnoreCase("Set-Cookie")
                    || entry.getValue() == null) {
                continue;
            }
            for (String value : entry.getValue()) {
                if (value != null && value.startsWith(SESSION_COOKIE + "=")) {
                    int end = value.indexOf(';');
                    return end >= 0 ? value.substring(0, end) : value;
                }
            }
        }
        return null;
    }

    private void nativeError(String message) {
        String script = "window.__zentraNativeAuthError && window.__zentraNativeAuthError("
                + JSONObject.quote(message) + ")";
        runOnUiThread(() -> {
            if (web != null && !errorShown) web.evaluateJavascript(script, null);
            else showError("ورود با گوگل انجام نشد", message);
        });
    }

    /* ---------------- WebView routing, files, load states ---------------- */

    private final class ZentraWebViewClient extends WebViewClient {
        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
            pageFinished = false;
            startLoadTimeout();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageFinished = true;
            errorShown = false;
            cancelLoadTimeout();
            Log.i(TAG, "Loaded " + url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String scheme = uri.getScheme();
            if ((scheme != null && scheme.equalsIgnoreCase("https")
                    && APP_HOST.equalsIgnoreCase(uri.getHost()))
                    || "zentra".equalsIgnoreCase(scheme)) {
                return false;
            }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception error) {
                Log.w(TAG, "Cannot open external link " + uri, error);
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            if (request.isForMainFrame()) {
                Log.e(TAG, "Main frame error: " + error.getDescription());
                showError("اتصال برقرار نشد", String.valueOf(error.getDescription()));
            }
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                        WebResourceResponse response) {
            if (request.isForMainFrame() && response.getStatusCode() >= 500) {
                showError("سرور در دسترس نیست", "کد وضعیت: " + response.getStatusCode());
            }
        }
    }

    private final class ZentraChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) filePathCallback.onReceiveValue(null);
            filePathCallback = callback;
            try {
                startActivityForResult(params.createIntent(), FILE_CHOOSER_REQUEST);
                return true;
            } catch (Exception error) {
                Log.w(TAG, "File chooser unavailable", error);
                filePathCallback = null;
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != FILE_CHOOSER_REQUEST || filePathCallback == null) return;
        Uri[] results = null;
        if (resultCode == RESULT_OK && data != null && data.getDataString() != null) {
            results = new Uri[]{Uri.parse(data.getDataString())};
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }

    private void download(String url, String userAgent, String mimeType) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Zentra download");
            String resolved = mimeType == null
                    ? MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                    MimeTypeMap.getFileExtensionFromUrl(url))
                    : mimeType;
            if (resolved != null) request.setMimeType(resolved);
            request.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,
                    "zentra-download-" + System.currentTimeMillis());
            DownloadManager manager = getSystemService(DownloadManager.class);
            if (manager != null) manager.enqueue(request);
        } catch (Exception error) {
            Log.w(TAG, "Download failed", error);
        }
    }

    /* ---------------- lifecycle ---------------- */

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack() && !errorShown) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onPause() {
        CookieManager.getInstance().flush();
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        if (!pageFinished && !errorShown && isOnline() && web != null) {
            Log.i(TAG, "Resume: retrying pending load");
            startLoadTimeout();
            web.loadUrl(targetUrl(getIntent()));
        }
    }

    @Override
    protected void onDestroy() {
        cancelLoadTimeout();
        io.shutdownNow();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
