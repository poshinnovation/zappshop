package com.zappshop.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * ZappShop for Android: the ZappShop website inside the app, plus a direct
 * connection to Bluetooth receipt printers that are paired in the phone's
 * Bluetooth settings (old-style "classic" Bluetooth, like Zomato / Swiggy).
 */
public class MainActivity extends Activity {
    static final String HOME = "https://zappshop.com/dashboard";
    static final int REQ_FILE = 11;
    static final int REQ_BT = 12;

    /** Sites that should open in their own app / the browser instead of inside ZappShop. */
    static final String[] EXTERNAL_HOSTS = {
        "wa.me", "whatsapp.com", "play.google.com", "apps.apple.com", "maps.google.com", "goo.gl",
        "youtube.com", "youtu.be", "instagram.com", "facebook.com", "fb.com", "x.com", "twitter.com",
    };

    WebView web;
    FrameLayout root;
    PrinterBridge printer;
    ValueCallback<Uri[]> fileCallback;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        fitSystemBars(root);

        setup(web);
        printer = new PrinterBridge(this, web);
        web.addJavascriptInterface(printer, "ZappShopNative");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return handleUrl(req.getUrl().toString(), false);
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                pageChanged(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline(view);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(params.createIntent(), REQ_FILE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    fileCallback = null;
                    toast("No app to pick files");
                    return false;
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                // Links that open a new tab / pop-up (payment pages, "View site"): show them in a full-screen window inside the app.
                openPopup(resultMsg);
                return true;
            }
        });

        web.setDownloadListener((url, ua, disposition, mime, length) -> {
            if (url.startsWith("http")) openExternal(url);
            else toast("Downloads aren't supported in the app yet. Open zappshop.com in Chrome to download.");
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(HOME);
    }

    /** Same browser settings for the main page and pop-ups. */
    @SuppressLint("SetJavaScriptEnabled")
    void setup(WebView w) {
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // order sounds
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " ZappShopApp/" + BuildConfig.VERSION_NAME);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, true);
    }

    /** Android 15 draws behind the status / navigation bars: keep the page clear of them (and of the keyboard). */
    void fitSystemBars(View v) {
        v.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
                view.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            }
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
    }

    /** Kitchen screen: dark bars and keep the screen on. Elsewhere: light bars, normal sleep. */
    void pageChanged(String url) {
        boolean kitchen = url != null && Uri.parse(url).getPath() != null && Uri.parse(url).getPath().startsWith("/kitchen");
        Window w = getWindow();
        if (kitchen) w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else w.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        int bg = kitchen ? Color.parseColor("#0B0716") : Color.WHITE;
        root.setBackgroundColor(bg);
        w.setStatusBarColor(bg);
        w.setNavigationBarColor(bg);
        View d = w.getDecorView();
        int flags = d.getSystemUiVisibility();
        if (kitchen) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        else flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        d.setSystemUiVisibility(flags);
    }

    /** true = handled outside the web page. */
    boolean handleUrl(String url, boolean fromPopup) {
        Uri u = Uri.parse(url);
        String scheme = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
        if (scheme.equals("http") || scheme.equals("https")) {
            String host = u.getHost() == null ? "" : u.getHost().toLowerCase();
            for (String h : EXTERNAL_HOSTS) {
                if (host.equals(h) || host.endsWith("." + h)) {
                    openExternal(url);
                    return true;
                }
            }
            return false; // ZappShop, payment pages etc. stay inside the app
        }
        if (scheme.equals("about") || scheme.equals("data") || scheme.equals("blob") || scheme.equals("javascript")) return false;
        if (scheme.equals("intent")) {
            try {
                Intent i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                try {
                    startActivity(i);
                } catch (ActivityNotFoundException e) {
                    String fallback = i.getStringExtra("browser_fallback_url");
                    if (fallback != null) openExternal(fallback);
                    else toast("App not installed");
                }
            } catch (Exception e) {
                toast("Couldn't open that link");
            }
            return true;
        }
        // upi:, tel:, sms:, mailto:, whatsapp:, market: … → the right app on the phone
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            toast(scheme.equals("upi") ? "No UPI app found on this phone" : "No app found to open this");
        }
        return true;
    }

    void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException e) {
            toast("No browser found");
        }
    }

    /** A new tab / pop-up from the page, shown full screen with a close button. */
    @SuppressLint("SetJavaScriptEnabled")
    void openPopup(Message resultMsg) {
        Dialog dialog = new Dialog(this, android.R.style.Theme_Material_Light_NoActionBar);
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(Color.WHITE);
        WebView pop = new WebView(this);
        setup(pop);
        pop.addJavascriptInterface(printer, "ZappShopNative");
        box.addView(pop, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        android.widget.TextView close = new android.widget.TextView(this);
        close.setText("✕  Close");
        close.setTextColor(Color.WHITE);
        close.setTextSize(14);
        close.setPadding(36, 20, 36, 20);
        close.setBackgroundColor(Color.parseColor("#CC1E1B2E"));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.gravity = android.view.Gravity.TOP | android.view.Gravity.END;
        lp.setMargins(0, 24, 24, 0);
        box.addView(close, lp);
        close.setOnClickListener(v -> dialog.dismiss());

        pop.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return handleUrl(req.getUrl().toString(), true);
            }
        });
        pop.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView window) {
                dialog.dismiss();
            }
        });
        dialog.setContentView(box);
        fitSystemBars(box);
        dialog.setOnDismissListener(d -> pop.destroy());
        dialog.show();
        ((WebView.WebViewTransport) resultMsg.obj).setWebView(pop);
        resultMsg.sendToTarget();
    }

    void showOffline(WebView view) {
        String html = "<html><body style=\"font-family:sans-serif;text-align:center;padding:60px 24px;color:#1e1b2e\">"
            + "<h2>No internet</h2><p>ZappShop needs the internet. Check Wi-Fi or mobile data.</p>"
            + "<button style=\"background:#9333ea;color:#fff;border:0;border-radius:12px;padding:14px 28px;font-size:16px\" "
            + "onclick=\"location.href='" + HOME + "'\">Try again</button></body></html>";
        view.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }

    void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onActivityResult(int req, int result, Intent data) {
        super.onActivityResult(req, result, data);
        if (req == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        super.onRequestPermissionsResult(req, perms, results);
        if (req == REQ_BT) printer.onPermission(results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        printer.shutdown();
        super.onDestroy();
    }
}
