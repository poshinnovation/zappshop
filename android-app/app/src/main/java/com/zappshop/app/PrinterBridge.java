package com.zappshop.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * window.ZappShopNative in the web page: lists the printers paired in the
 * phone's Bluetooth settings and sends receipts to them over classic Bluetooth
 * (Serial Port Profile), the same way Zomato / Swiggy partner apps print.
 * The connection stays open between prints, so printing is instant.
 * Results come back to the page through window.__zsNativeDone(id, ok, message).
 */
public class PrinterBridge {
    static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    /** Close an idle connection after this long (printers fall asleep; reconnecting takes ~1 s). */
    static final long IDLE_MS = 3 * 60 * 1000;

    final MainActivity act;
    final WebView web;
    final ExecutorService io = Executors.newSingleThreadExecutor();
    BluetoothSocket sock;
    String sockAddr;
    long lastUse;
    String pendingPermission;

    PrinterBridge(MainActivity act, WebView web) {
        this.act = act;
        this.web = web;
    }

    BluetoothAdapter adapter() {
        BluetoothManager m = (BluetoothManager) act.getSystemService(Context.BLUETOOTH_SERVICE);
        return m == null ? null : m.getAdapter();
    }

    boolean hasPermission() {
        if (Build.VERSION.SDK_INT < 31) return true;
        return act.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public String version() {
        return BuildConfig.VERSION_NAME;
    }

    /** "none" (no Bluetooth) · "noperm" (not allowed yet) · "off" · "on" */
    @JavascriptInterface
    public String state() {
        BluetoothAdapter a = adapter();
        if (a == null) return "none";
        if (!hasPermission()) return "noperm";
        try {
            return a.isEnabled() ? "on" : "off";
        } catch (SecurityException e) {
            return "noperm";
        }
    }

    /** Ask for the "Nearby devices" permission (Android 12+). Answer comes back through __zsNativeDone. */
    @JavascriptInterface
    public void requestBluetooth(String id) {
        act.runOnUiThread(() -> {
            if (hasPermission()) {
                done(id, true, "");
                return;
            }
            pendingPermission = id;
            act.requestPermissions(new String[] {Manifest.permission.BLUETOOTH_CONNECT}, MainActivity.REQ_BT);
        });
    }

    void onPermission(boolean granted) {
        if (pendingPermission == null) return;
        done(pendingPermission, granted, granted ? "" : "Please allow 'Nearby devices' so ZappShop can use your printer.");
        pendingPermission = null;
    }

    /** Paired devices as JSON: [{name, address, printer}], likely printers first. */
    @JavascriptInterface
    public String paired() {
        JSONArray out = new JSONArray();
        BluetoothAdapter a = adapter();
        if (a == null || !hasPermission()) return out.toString();
        try {
            List<JSONObject> printers = new ArrayList<>();
            List<JSONObject> others = new ArrayList<>();
            for (BluetoothDevice d : a.getBondedDevices()) {
                JSONObject o = new JSONObject();
                String name = d.getName() == null ? d.getAddress() : d.getName();
                boolean p = looksLikePrinter(d, name);
                o.put("name", name);
                o.put("address", d.getAddress());
                o.put("printer", p);
                (p ? printers : others).add(o);
            }
            for (JSONObject o : printers) out.put(o);
            for (JSONObject o : others) out.put(o);
        } catch (Exception e) {
            // SecurityException / JSON: return what we have
        }
        return out.toString();
    }

    static boolean looksLikePrinter(BluetoothDevice d, String name) {
        try {
            BluetoothClass c = d.getBluetoothClass();
            if (c != null && c.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) return true;
        } catch (SecurityException ignored) {
        }
        String n = name.toLowerCase(Locale.ROOT);
        String[] hints = {"print", "pos", "mtp", "pt-", "pt2", "rpp", "xp-", "goojprt", "zjiang", "thermal", "receipt", "58mm", "80mm", "bluetooth printer", "inner", "mpt", "spp", "epson", "tvs", "blueprints", "atpos", "everycom"};
        for (String h : hints) if (n.contains(h)) return true;
        return false;
    }

    @JavascriptInterface
    public void openBluetoothSettings() {
        act.runOnUiThread(() -> {
            try {
                act.startActivity(new Intent(Settings.ACTION_BLUETOOTH_SETTINGS));
            } catch (Exception e) {
                act.toast("Open Settings → Bluetooth on your phone");
            }
        });
    }

    @JavascriptInterface
    public void enableBluetooth() {
        act.runOnUiThread(() -> {
            try {
                act.startActivity(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE));
            } catch (Exception e) {
                openBluetoothSettings();
            }
        });
    }

    /** Send ESC/POS bytes (base64) to the printer with this address. */
    @JavascriptInterface
    public void print(String id, String address, String base64) {
        io.execute(() -> {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                if (address.startsWith("lan:")) {
                    writeLan(address.substring(4), data);
                    done(id, true, "");
                    return;
                }
                try {
                    write(address, data);
                } catch (IOException first) {
                    // Printer slept or was switched off and on: reconnect once and try again.
                    close();
                    write(address, data);
                }
                done(id, true, "");
            } catch (SecurityException e) {
                close();
                done(id, false, "Please allow 'Nearby devices' for ZappShop in phone settings.");
            } catch (Exception e) {
                close();
                done(id, false, address.startsWith("lan:")
                        ? "Couldn't reach the Wi-Fi printer. Check its IP address and that this phone is on the same Wi-Fi."
                        : "Couldn't reach the printer. Check it's switched on and paired, then try again.");
            }
        });
    }

    @JavascriptInterface
    public void disconnect() {
        io.execute(this::close);
    }

    /** Network (Wi-Fi / LAN) receipt printer: raw ESC/POS on port 9100. "host" or "host:port". */
    void writeLan(String target, byte[] data) throws IOException {
        String host = target;
        int port = 9100;
        int c = target.lastIndexOf(':');
        if (c > 0) {
            host = target.substring(0, c);
            try {
                port = Integer.parseInt(target.substring(c + 1));
            } catch (NumberFormatException ignored) {
            }
        }
        try (Socket s = new Socket()) {
            s.connect(new InetSocketAddress(host, port), 4000);
            s.setSoTimeout(8000);
            OutputStream os = s.getOutputStream();
            for (int i = 0; i < data.length; i += 4096) {
                os.write(data, i, Math.min(4096, data.length - i));
            }
            os.flush();
        }
    }

    void write(String address, byte[] data) throws IOException {
        connect(address);
        OutputStream os = sock.getOutputStream();
        for (int i = 0; i < data.length; i += 1024) {
            os.write(data, i, Math.min(1024, data.length - i));
            os.flush();
        }
        lastUse = System.currentTimeMillis();
    }

    void connect(String address) throws IOException {
        boolean fresh = sock != null && sock.isConnected() && address.equals(sockAddr) && System.currentTimeMillis() - lastUse < IDLE_MS;
        if (fresh) return;
        close();
        BluetoothAdapter a = adapter();
        if (a == null) throw new IOException("No Bluetooth");
        if (!a.isEnabled()) throw new IOException("Bluetooth off");
        BluetoothDevice d = a.getRemoteDevice(address);
        try {
            if (hasScan()) a.cancelDiscovery();
        } catch (SecurityException ignored) {
        }
        BluetoothSocket s = null;
        try {
            s = d.createRfcommSocketToServiceRecord(SPP);
            s.connect();
        } catch (IOException e1) {
            quiet(s);
            try {
                s = d.createInsecureRfcommSocketToServiceRecord(SPP);
                s.connect();
            } catch (IOException e2) {
                quiet(s);
                try {
                    // Some cheap printers only answer on channel 1.
                    Method m = d.getClass().getMethod("createRfcommSocket", int.class);
                    s = (BluetoothSocket) m.invoke(d, 1);
                    s.connect();
                } catch (Exception e3) {
                    quiet(s);
                    throw new IOException("connect failed", e3);
                }
            }
        }
        sock = s;
        sockAddr = address;
        lastUse = System.currentTimeMillis();
    }

    boolean hasScan() {
        if (Build.VERSION.SDK_INT < 31) return true;
        return act.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED;
    }

    static void quiet(BluetoothSocket s) {
        try {
            if (s != null) s.close();
        } catch (IOException ignored) {
        }
    }

    void close() {
        quiet(sock);
        sock = null;
        sockAddr = null;
    }

    void done(String id, boolean ok, String msg) {
        String js = "window.__zsNativeDone&&window.__zsNativeDone(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(msg) + ")";
        act.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    void shutdown() {
        io.execute(this::close);
        io.shutdown();
    }
}
