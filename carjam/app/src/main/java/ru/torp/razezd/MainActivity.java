package ru.torp.razezd;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Scanner;

public class MainActivity extends Activity {
    private static final String RELEASES = "https://api.github.com/repos/Torp-ww/FORclaude/releases?per_page=100";
    private WebView web;
    private int newVer = 0;
    private String newUrl;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF2C3550);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    private int currentVersion() {
        try {
            PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
            return (int) (Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode);
        } catch (Exception e) { return 0; }
    }

    private void send(String json) {
        final String js = "window.onUpdate && window.onUpdate(" + json + ")";
        runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private static String msg(String state, String text) {
        try { return new JSONObject().put("state", state).put("text", text).toString(); }
        catch (Exception e) { return "{}"; }
    }

    private class Bridge {
        @JavascriptInterface public int version() { return currentVersion(); }

        @JavascriptInterface public void check() {
            new Thread(() -> {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(RELEASES).openConnection();
                    c.setConnectTimeout(10000); c.setReadTimeout(15000);
                    c.setRequestProperty("Accept", "application/vnd.github+json");
                    Scanner sc = new Scanner(c.getInputStream(), "UTF-8").useDelimiter("\\A");
                    JSONArray list = new JSONArray(sc.hasNext() ? sc.next() : "[]");
                    int best = 0; String url = null;
                    for (int i = 0; i < list.length(); i++) {
                        JSONObject r = list.getJSONObject(i);
                        String tag = r.optString("tag_name");
                        if (!tag.startsWith("razezd-")) continue;
                        int n = Integer.parseInt(tag.substring(7));
                        JSONArray a = r.getJSONArray("assets");
                        for (int j = 0; j < a.length(); j++) {
                            JSONObject as = a.getJSONObject(j);
                            if (as.getString("name").endsWith(".apk") && n > best) { best = n; url = as.getString("browser_download_url"); }
                        }
                    }
                    int cur = currentVersion();
                    if (best > cur && url != null) {
                        newVer = best; newUrl = url;
                        send(new JSONObject().put("state", "new").put("ver", best).put("cur", cur).toString());
                    } else {
                        send(msg("none", "У вас последняя версия (сборка " + cur + ")"));
                    }
                } catch (Exception e) {
                    send(msg("error", "Не удалось проверить обновления. Проверьте интернет."));
                }
            }).start();
        }

        @JavascriptInterface public void install() {
            if (newUrl == null) return;
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                send(msg("perm", "Разрешите установку из этого приложения и нажмите «Обновить» ещё раз"));
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                startActivity(i);
                return;
            }
            final String url = newUrl;
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "update");
                    dir.mkdirs();
                    File f = new File(dir, "razezd.apk");
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000); c.setReadTimeout(30000);
                    int total = c.getContentLength(), got = 0, last = -1;
                    try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                        byte[] buf = new byte[16384]; int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n); got += n;
                            int pct = total > 0 ? got * 100 / total : 0;
                            if (pct != last) { last = pct; send(msg("load", "Скачивание… " + pct + "%")); }
                        }
                    }
                    send(msg("ready", "Открываю установщик…"));
                    Uri uri = FileProvider.getUriForFile(MainActivity.this, "ru.torp.razezd.fp", f);
                    Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) {
                    send(msg("error", "Не удалось скачать обновление. Попробуйте ещё раз."));
                }
            }).start();
        }
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack && window.onBack()", value -> {
            if (!"true".equals(value)) finish();
        });
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
}
