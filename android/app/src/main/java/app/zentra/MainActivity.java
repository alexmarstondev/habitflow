package app.zentra;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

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
 * The product's single UI is the React/FastAPI web app. This activity gives it a
 * real launcher presence, native Google sign-in, local notifications, deep
 * links, correct back/lifecycle behaviour and external-browser routing — without
 * duplicating any interface code. No local assets or fabricated data are loaded.
 */
public class MainActivity extends Activity {

    private static final String APP_HOST = "zentraa.up.railway.app";
    private static final String APP_URL = "https://" + APP_HOST + "/";
    private static final String TOKEN_ENDPOINT = APP_URL + "api/auth/google/token";
    private static final String SESSION_COOKIE = "habitflow_session";

    private static final String CHANNEL_HABITS = "zentra_habits";
    private static final String CHANNEL_FOCUS = "zentra_focus";
    private static final String CHANNEL_ACHIEVEMENTS = "zentra_achievements";
    private static final int NOTIFICATION_PERMISSION_REQUEST = 42;
    private static final int FILE_CHOOSER_REQUEST = 43;

    private WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private ValueCallback<Uri[]> filePathCallback;
    private int notificationId = 100;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        createNotificationChannels();

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(false);
        settings.setUserAgentString(settings.getUserAgentString() + " ZentraApp/1.0");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new NativeBridge(), "ZentraAndroid");
        web.setWebViewClient(new ZentraWebViewClient());
        web.setWebChromeClient(new ZentraChromeClient());
        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) ->
                download(url, userAgent, contentDisposition, mimeType));
        web.loadUrl(targetUrl(getIntent()));

        setContentView(web);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (web != null && intent.getData() != null) {
            web.loadUrl(targetUrl(intent));
        }
    }

    private static String targetUrl(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null) return APP_URL;
        String url = data.toString();
        if (url.startsWith(APP_URL) || url.startsWith("zentra://app")) return APP_URL;
        return APP_URL;
    }

    /* ---------------- native bridge ---------------- */

    /** Contract with frontend/src/lib/native.ts. */
    private final class NativeBridge {
        @JavascriptInterface
        public void signInWithGoogle() {
            runOnUiThread(MainActivity.this::beginGoogleSignIn);
        }

        /** Local, permission-respecting notifications driven by real app events. */
        @JavascriptInterface
        public void notify(String channel, String title, String body) {
            final String id = switch (channel == null ? "" : channel) {
                case "habits" -> CHANNEL_HABITS;
                case "focus" -> CHANNEL_FOCUS;
                case "achievements" -> CHANNEL_ACHIEVEMENTS;
                default -> CHANNEL_HABITS;
            };
            runOnUiThread(() -> showNotification(id, title, body));
        }
    }

    /* ---------------- notifications ---------------- */

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        createChannel(manager, CHANNEL_HABITS, "عادت‌ها", "یادآوری عادت‌های امروز");
        createChannel(manager, CHANNEL_FOCUS, "تمرکز", "پایان جلسه و یادآوری تمرکز");
        createChannel(manager, CHANNEL_ACHIEVEMENTS, "دستاوردها", "باز شدن مراحل و دستاوردها");
    }

    private static void createChannel(NotificationManager manager, String id, String name, String description) {
        NotificationChannel channel = new NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(description);
        manager.createNotificationChannel(channel);
    }

    private void showNotification(String channelId, String title, String body) {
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
        CredentialManager.create(this).getCredentialAsync(
                this, request, null, io,
                new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        handleCredential(result.getCredential());
                    }

                    @Override
                    public void onError(GetCredentialException error) {
                        nativeError("ورود با گوگل انجام نشد.");
                    }
                });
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
                    runOnUiThread(() -> {
                        CookieManager.getInstance().setCookie(APP_URL, cookie);
                        CookieManager.getInstance().flush();
                        web.loadUrl(APP_URL + "?auth=google");
                    });
                } else {
                    nativeError("ورود با گوگل انجام نشد.");
                }
            } catch (Exception error) {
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
        runOnUiThread(() -> web.evaluateJavascript(script, null));
    }

    /* ---------------- WebView routing, files, offline ---------------- */

    private final class ZentraWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (url.startsWith(APP_URL) || url.startsWith("zentra://app")) return false;
            // Anything else (Telegram, payment, external docs) opens outside the app.
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
                return true;
            }
            return true;
        }

        @Override
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (failingUrl != null && failingUrl.equals(web.getUrl())) {
                view.loadData(
                        "<div dir='rtl' style='font-family:sans-serif;text-align:center;"
                                + "padding:48px;color:#F5F5F5;background:#0A0A0C'>"
                                + "<h2>اتصال برقرار نشد</h2>"
                                + "<p>دوباره تلاش کن.</p>"
                                + "<a href='" + APP_URL + "' style='color:#E05A4F'>تلاش دوباره</a></div>",
                        "text/html; charset=utf-8", "UTF-8");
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
        if (resultCode == RESULT_OK && data != null) {
            String path = data.getDataString();
            if (path != null) results = new Uri[]{Uri.parse(path)};
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }

    private void download(String url, String userAgent, String contentDisposition, String mimeType) {
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Zentra download");
            request.setMimeType(mimeType == null ? MimeTypeMap.getSingleton()
                    .getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(url)) : mimeType);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS,
                    "zentra-download-" + System.currentTimeMillis());
            DownloadManager manager = getSystemService(DownloadManager.class);
            if (manager != null) manager.enqueue(request);
        } catch (Exception ignored) {
            // A failed download must never take the session down.
        }
    }

    /* ---------------- lifecycle ---------------- */

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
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
    }

    @Override
    protected void onDestroy() {
        io.shutdownNow();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
