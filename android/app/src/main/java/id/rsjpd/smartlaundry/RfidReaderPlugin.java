package id.rsjpd.smartlaundry;

import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import com.rfid.trans.UHFLib;
import com.rfid.trans.ReadTag;
import com.rfid.trans.ReaderParameter;
import com.rfid.trans.TagCallback;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Jembatan Capacitor ke SDK reader Android dari vendor (CReader_Uhf.jar).
 *
 * Nama method dan event sengaja sama persis dengan window.electronApi.reader
 * pada versi desktop, sehingga src/services/rfid.ts memakai satu jalur kode
 * untuk Electron maupun Android tanpa mengubah file UI satu pun.
 *
 * Catatan kontrak SDK yang sudah diverifikasi dari bytecode jar:
 *  - new UHFLib(1, name) lalu Connect(ip, port) = koneksi TCP/IP.
 *  - Inventory(..., antenna, ...) meneruskan nilai antenna apa adanya, jadi
 *    pemanggil wajib memberi port | 0x80. antenna 0 berarti reader yang
 *    memilih antenanya sendiri.
 *  - SetRfPowerByAnt hanya menerima array sepanjang 4, 8, atau 16; panjang
 *    lain ditolak 0xFF di sisi Java tanpa pernah sampai ke reader.
 *  - SetAntenna membaca ReaderParameter.MaxAntennaNum, jadi parameter harus
 *    dikirim lebih dulu.
 *  - Password pada WriteEPC / ReadDataByEPC / WriteDataByEPC bertipe byte[4],
 *    sedangkan pada Lock / Kill tetap String 8 karakter hex.
 */
@CapacitorPlugin(name = "RfidReader")
public class RfidReaderPlugin extends Plugin {

    private static final String TAG = "RfidReader";
    private static final int MAX_ANTENNAS = 16;
    private static final int MODULE_TCP = 1;
    private static final String DEV_NAME = "UHF3180M";

    private static final String EV_LOG = "log";
    private static final String EV_TAG = "tag";
    private static final String EV_CONNECTION = "connection";
    private static final String EV_ANTENNAS = "antennas";

    // Panjang SetRfPowerByAnt yang diizinkan SDK.
    private static final int[] POWER_LENS = {4, 8, 16};

    private final ExecutorService io = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "rfid-io");
        t.setDaemon(true);
        return t;
    });

    private final ScheduledExecutorService scheduler =
            Executors.newSingleThreadScheduledExecutor(r -> {
                Thread t = new Thread(r, "rfid-sched");
                t.setDaemon(true);
                return t;
            });

    private UHFLib lib;
    private final AtomicBoolean scanning = new AtomicBoolean(false);
    private ScheduledFuture<?> pollTask;
    private final AtomicInteger pollCursor = new AtomicInteger(0);

    // Tag dikumpulkan dulu lalu dikirim per batch supaya lalu lintas bridge
    // tidak meledak saat ratusan tag per detik.
    private final List<JSONObject> pendingTags = new ArrayList<>();
    private ScheduledFuture<?> flushTask;
    private static final int TAG_FLUSH_INTERVAL_MS = 200;

    private int powerLen = 4;
    private String applySummary = "";

    private final Map<String, Object> settings = new LinkedHashMap<>();

    private String ip = "";
    private int port = 6000;
    private int antennaNum = 4;
    private boolean antennaNumDetected = false;
    private String readerType = "";
    private String version = "";
    private String lastData = "";
    private boolean streamMode = false;
    // Port yang pernah memancarkan tag, dipakai sebagai fallback deteksi antena.
    private final Set<Integer> seenAntennas = new LinkedHashSet<>();

    private int[] lastTagAntennas() {
        synchronized (seenAntennas) {
            int[] out = new int[seenAntennas.size()];
            int i = 0;
            for (Integer v : seenAntennas) out[i++] = v;
            return out;
        }
    }

    public RfidReaderPlugin() {
        // Defaults hanya sebagai fallback kalo reader gagal dibaca
        // Nilai aktual akan dibaca dari reader saat konek via readSettingsFromReader()
        settings.put("power", 33);        // Fallback default 33dBm
        settings.put("qValue", 4);
        settings.put("session", 0);
        settings.put("target", 0);
        settings.put("scanTime", 10);
        settings.put("retryTimes", 3);
        settings.put("beep", true);
        settings.put("powerOnce", true);
        settings.put("checkAnt", false);
        settings.put("antennas", defaultAntennas());
        settings.put("password", "00000000");
        settings.put("tid", tidParam(false, 0, 6));
        settings.put("region", regionParam(17, 36, 36));
    }

    private static JSONObject regionParam(int band, int dmax, int dmin) {
        JSONObject o = new JSONObject();
        try {
            o.put("band", band);
            o.put("maxIdx", dmax);
            o.put("minIdx", dmin);
        } catch (JSONException ignored) {
        }
        return o;
    }

    private static JSONArray defaultAntennas() {
        JSONArray a = new JSONArray();
        for (int i = 0; i < MAX_ANTENNAS; i++) a.put(i == 0);
        return a;
    }

    private static JSONObject tidParam(boolean read, int adr, int len) {
        JSONObject o = new JSONObject();
        try {
            o.put("read", read);
            o.put("adr", adr);
            o.put("len", len);
        } catch (JSONException ignored) {
        }
        return o;
    }

    // --- Helper -------------------------------------------------------------

    private void log(String msg) {
        Log.i(TAG, msg);
        JSObject payload = new JSObject();
        payload.put("message", msg);
        notifyListeners(EV_LOG, payload);
    }

    private void emitConnection(boolean connected, String message, Boolean scanningNow) {
        JSObject payload = new JSObject();
        payload.put("connected", connected);
        if (message != null) payload.put("message", message);
        if (scanningNow != null) payload.put("scanning", scanningNow);
        notifyListeners(EV_CONNECTION, payload);
    }

    private void addTag(ReadTag tag) {
        if (tag == null || tag.epcId == null) return;
        JSONObject o = new JSONObject();
        try {
            o.put("epc", tag.epcId);
            if (tag.memId != null) o.put("tid", tag.memId);
            // antId di SDK 0..15, UI desktop memakai 1..16.
            int antIdx = tag.antId & 0xff;
            o.put("antenna", antIdx + 1);
            o.put("rssi", tag.rssi);
            o.put("mode", "EPC");
            seenAntennas.add(antIdx);
        } catch (JSONException ignored) {
            return;
        }
        synchronized (pendingTags) {
            pendingTags.add(o);
        }
        if (flushTask == null) {
            flushTask = scheduler.schedule(this::flushTags, TAG_FLUSH_INTERVAL_MS,
                    TimeUnit.MILLISECONDS);
        }
    }

    private void flushTags() {
        flushTask = null;
        List<JSONObject> batch;
        synchronized (pendingTags) {
            if (pendingTags.isEmpty()) return;
            batch = new ArrayList<>(pendingTags);
            pendingTags.clear();
        }
        for (JSONObject tag : batch) {
            JSObject payload = new JSObject();
            payload.put("tag", tag);
            notifyListeners(EV_TAG, payload);
        }
    }

    private void quiesce() {
        scanning.set(false);
        if (pollTask != null) {
            pollTask.cancel(false);
            pollTask = null;
        }
        if (lib != null) {
            try {
                lib.StopRead();
            } catch (Throwable ignored) {
            }
        }
    }

    private static int intOf(Object value, int fallback) {
        if (value instanceof Number) return ((Number) value).intValue();
        if (value instanceof String) {
            try {
                return Integer.parseInt(((String) value).trim());
            } catch (NumberFormatException ignored) {
            }
        }
        return fallback;
    }

    private static boolean boolOf(Object value, boolean fallback) {
        if (value instanceof Boolean) return (Boolean) value;
        if (value instanceof String) return Boolean.parseBoolean((String) value);
        return fallback;
    }

    private static String strOf(Object value, String fallback) {
        return value instanceof String && !((String) value).isEmpty()
                ? (String) value : fallback;
    }

    private static byte[] hexToBytes(String hex) {
        String clean = hex == null ? "" : hex.replaceAll("[^0-9a-fA-F]", "");
        byte[] out = new byte[clean.length() / 2];
        for (int i = 0; i < out.length; i++) {
            out[i] = (byte) Integer.parseInt(clean.substring(i * 2, i * 2 + 2), 16);
        }
        return out;
    }

    private static byte[] passwordBytes(String password) {
        byte[] p = hexToBytes(strOf(password, "00000000"));
        if (p.length == 4) return p;
        byte[] fixed = new byte[4];
        System.arraycopy(p, 0, fixed, 0, Math.min(4, p.length));
        return fixed;
    }

    private static String bytesToHex(byte[] b) {
        if (b == null) return "";
        StringBuilder sb = new StringBuilder(b.length * 2);
        for (byte v : b) sb.append(String.format("%02X", v));
        return sb.toString();
    }

    private int clampPower(int dbm) {
        return Math.max(0, Math.min(33, dbm));
    }

    private int qValue() {
        return Math.max(0, Math.min(15, intOf(settings.get("qValue"), 6)));
    }

    private int target() {
        return intOf(settings.get("target"), 0) & 0x03;
    }

    private int scanTime() {
        return Math.max(1, Math.min(50, intOf(settings.get("scanTime"), 20)));
    }

    /**
     * Session 253/254/255 membuat reader mengabaikan pemilihan antena, jadi
     * untuk loop per-port kita paksa S0..S3 seperti rfid-core.js di desktop.
     */
    private boolean sessionIsReaderMultiplexed() {
        return intOf(settings.get("session"), 0) >= 4;
    }

    private int perPortSession() {
        int s = intOf(settings.get("session"), 0);
        return (s >= 0 && s <= 3) ? s : 0;
    }

    private int antennaMask() {
        Object active = settings.get("activeAntennas");
        if (active instanceof Number) {
            int m = ((Number) active).intValue();
            if (m != 0) return m;
        }
        int mask = 0;
        JSONArray arr = (JSONArray) settings.get("antennas");
        for (int i = 0; i < MAX_ANTENNAS; i++) {
            Object v = arr != null && i < arr.length() ? arr.opt(i) : null;
            boolean on = v instanceof Boolean ? (Boolean) v : Boolean.parseBoolean(String.valueOf(v));
            if (on) mask |= (1 << i);
        }
        return mask == 0 ? 0x01 : mask;
    }

    // Semua port fisik yang terdeteksi reader (untuk probing / deteksi otomatis)
    private int[] physicalPorts() {
        int total = Math.max(1, Math.min(MAX_ANTENNAS, antennaNum));
        int[] out = new int[total];
        for (int i = 0; i < total; i++) out[i] = i;
        return out;
    }

    private int[] activePorts() {
        int mask = antennaMask();
        int total = Math.max(1, Math.min(MAX_ANTENNAS, antennaNum));
        List<Integer> ports = new ArrayList<>();
        for (int i = 0; i < total; i++) {
            if ((mask & (1 << i)) != 0) ports.add(i);
        }
        if (ports.isEmpty()) {
            for (int i = 0; i < total; i++) ports.add(i);
        }
        int[] out = new int[ports.size()];
        for (int i = 0; i < out.length; i++) out[i] = ports.get(i);
        return out;
    }

    /**
     * Daya satu port. Port aktif dapat power yang sama, port non-aktif 0 dBm.
     * Nilai 0 dari pembacaan reader diabaikan supaya port tidak terkunci 0 dBm.
     */
    private int powerFor(int portIndex) {
        JSONArray ant = (JSONArray) settings.get("antennas");
        boolean on = ant != null && portIndex < ant.length() && boolOf(ant.opt(portIndex), false);
        if (!on) return 0;
        JSONArray arr = (JSONArray) settings.get("powerList");
        int fallback = intOf(settings.get("power"), 33);
        if (arr != null && portIndex < arr.length()) {
            int v = intOf(arr.opt(portIndex), 0);
            if (v > 0) return clampPower(v);
        }
        return clampPower(fallback);
    }

    /**
     * ReaderParameter harus dikirim sebelum SetAntenna dan Inventory karena
     * keduanya membaca MaxAntennaNum dari objek itu.
     */
    private void buildInventoryParameter() {
        if (lib == null) return;
        try {
            ReaderParameter p = new ReaderParameter();
            p.ComAddr = 0x00;
            // Memory 2 = area EPC, 3 = area TID. Tanpa ini reader bisa saja
            // membaca area yang salah sehingga tag tidak terbaca.
            boolean tidMode = intOf(settings.get("readMode"), 0) == 1;
            p.Memory = tidMode ? 3 : 2;
            p.IvtType = tidMode ? 1 : 0;
            p.QValue = qValue();
            p.Session = intOf(settings.get("session"), 0);
            p.ScanTime = scanTime();
            p.Target = target();
            p.Antenna = antennaMask();
            p.MaxAntennaNum = Math.max(1, Math.min(MAX_ANTENNAS, antennaNum));
            p.Password = strOf(settings.get("password"), "00000000");
            JSONObject tid = (JSONObject) settings.get("tid");
            p.TidPtr = tid != null ? tid.optInt("adr", 0) : 0;
            p.TidLen = (tid != null && tid.optBoolean("read", false)) ? tid.optInt("len", 6) : 0;
            p.reTryCount = intOf(settings.get("retryTimes"), 3);
            p.Interval = 0;
            lib.SetInventoryPatameter(p);
        } catch (Throwable e) {
            log("Gagal menyusun parameter inventory: " + e.getMessage());
        }
    }

    private static JSObject ok(boolean good, String message) {
        JSObject r = new JSObject();
        r.put("ok", good);
        r.put("message", message);
        return r;
    }

    // --- Plugin methods -----------------------------------------------------

    @PluginMethod
    public void status(PluginCall call) {
        try {
            JSObject r = new JSObject();
            r.put("connected", lib != null);
            r.put("scanning", scanning.get());
            r.put("ip", ip);
            r.put("port", port);
            r.put("antennaNum", antennaNum);
            r.put("antennaNumDetected", antennaNumDetected);
            r.put("readerType", readerType);
            r.put("version", version);
            r.put("dllPath", "CReader_Uhf.jar");
            r.put("maxSettablePorts", powerLen);
            r.put("streamMode", streamMode);
            r.put("comAddr", 0);
            r.put("comPort", -1);
            r.put("portHandle", lib != null ? 1 : -1);
            r.put("lastData", lastData);
            r.put("missingFns", 0);
            JSObject settingsObj = new JSObject();
            for (Map.Entry<String, Object> e : settings.entrySet()) {
                settingsObj.put(e.getKey(), e.getValue());
            }
            r.put("settings", settingsObj);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Gagal membaca status: " + e.getMessage());
        }
    }

    @PluginMethod
    public void connect(PluginCall call) {
        final String targetIp = call.getString("ip", "192.168.1.190");
        final int targetPort = call.getInt("port", 6000);
        io.execute(() -> {
            try {
                if (lib != null) {
                    try {
                        lib.DisConnect();
                    } catch (Throwable ignored) {
                    }
                    lib = null;
                }
                UHFLib newLib = new UHFLib(MODULE_TCP, DEV_NAME);
                int ret = newLib.Connect(targetIp, targetPort);
                if (ret != 0) {
                    lib = null;
                    String msg = "Koneksi reader ditolak: 0x"
                            + String.format("%02X", ret & 0xff) + " - " + returnDesc(ret);
                    log(msg);
                    emitConnection(false, msg, null);
                    call.resolve(ok(false, msg));
                    return;
                }
                lib = newLib;
                ip = targetIp;
                port = targetPort;
                log("Terhubung: " + targetIp + ":" + targetPort);
                readIdentity();
                detectAntennaCount();
                readSettingsFromReader();  // Baca setting aktual dari reader, sync ke UI
                emitConnection(true, null, false);
                JSObject r = ok(true, "Reader terhubung (" + antennaNum + " port antena)");
                r.put("antennaNum", antennaNum);
                // Include updated settings so frontend syncs immediately
                JSObject settingsObj = new JSObject();
                for (Map.Entry<String, Object> e : settings.entrySet()) {
                    settingsObj.put(e.getKey(), e.getValue());
                }
                r.put("settings", settingsObj);
                call.resolve(r);
                // Auto-detect antena jalan di background (JANGAN auto-apply setting,
                // setting reader dibiarkan apa adanya sampai user klik "Terapkan ke reader")
                new Thread(() -> detectAntennasInternal(), "rfid-antenna-detect").start();
            } catch (Throwable e) {
                lib = null;
                String msg = "Gagal konek reader: " + e.getMessage();
                log(msg);
                emitConnection(false, msg, null);
                call.resolve(ok(false, msg));
            }
        });
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        io.execute(() -> {
            try {
                quiesce();
                if (lib != null) {
                    lib.DisConnect();
                    lib = null;
                }
                log("Reader diputus");
                emitConnection(false, "Reader diputus", false);
                call.resolve(ok(true, "Reader diputus"));
            } catch (Throwable e) {
                call.reject("Gagal memutus reader: " + e.getMessage());
            }
        });
    }

    /** Mode kontinu (StartRead + callback), sama seperti RS UMUM. Fallback ke poll. */
    @PluginMethod
    public void startScan(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                Integer t = call.getInt("target", null);
                if (t != null) settings.put("target", t);
                if (startStreamInternal()) {
                    JSObject r = ok(true, "Scan dimulai (mode kontinu)");
                    r.put("antennaNum", antennaNum);
                    call.resolve(r);
                } else {
                    startPollLoop();
                    JSObject r = ok(true, "Scan dimulai (mode poll)");
                    r.put("antennaNum", antennaNum);
                    call.resolve(r);
                }
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal memulai scan: " + e.getMessage()));
            }
        });
    }

    /**
     * Scan kontinu: SDK reader yang mengatur sendiri siklus inventory tanpa
     * jeda antar port. Jalur inilah yang dipakai RS UMUM (StartRead).
     * Return true kalau reader menerimanya.
     */
    private boolean startStreamInternal() {
        if (lib == null) return false;
        if (pollTask != null) {
            pollTask.cancel(false);
            pollTask = null;
        }
        if (scanning.get()) {
            try { lib.StopRead(); } catch (Throwable ignored) { }
            scanning.set(false);
        }
        scanning.set(true);
        streamMode = false;
        pollCursor.set(0);
        // Daya seragam + masking antena sebelum scan, sama seperti RS UMUM.
        applyUniformPower();
        buildInventoryParameter();
        try {
            int ret = lib.SetAntenna((byte) 1, (byte) antennaMask());
            log("SetAntenna ret=0x" + String.format("%02X", ret & 0xff));
        } catch (Throwable e) {
            log("SetAntenna tidak dipakai: " + e.getMessage());
        }
        try {
            lib.SetCallBack(new TagCallback() {
                @Override
                public void tagCallback(ReadTag tag) {
                    addTag(tag);
                }

                @Override
                public int tagCallbackFailed(int reason) {
                    return 0;
                }

                @Override
                public int BoxInvenoryCallBack(int a, int b) {
                    return 0;
                }

                @Override
                public void ReadOver() {
                }
            });
        } catch (Throwable e) {
            log("SetCallBack gagal: " + e.getMessage());
        }
        int ret;
        try {
            ret = lib.StartRead();
        } catch (Throwable e) {
            log("StartRead error: " + e.getMessage());
            scanning.set(false);
            return false;
        }
        if (ret == 0) {
            streamMode = true;
            log("Scan mode kontinu aktif (StartRead, " + antennaNum + " port)");
            emitConnection(true, null, true);
            return true;
        }
        log("StartRead ditolak 0x" + String.format("%02X", ret & 0xff) + ", fallback ke poll");
        scanning.set(false);
        try { lib.StopRead(); } catch (Throwable ignored) { }
        return false;
    }

    /**
     * Mode kontinu lewat callback push milik SDK Android. Jalur ini tidak
     * tersedia di DLL desktop. Kalau reader menolaknya, jatuh ke mode poll.
     */
    @PluginMethod
    public void startStreamScan(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                Integer t = call.getInt("target", null);
                if (t != null) settings.put("target", t);

                scanning.set(true);
                streamMode = false;
                pollCursor.set(0);
                buildInventoryParameter();
                if (startStreamInternal()) {
                    call.resolve(ok(true, "Scan dimulai (mode kontinu/callback)"));
                } else {
                    startPollLoop();
                    call.resolve(ok(true, "Scan dimulai (mode poll)"));
                }
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal memulai scan: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void stopScan(PluginCall call) {
        io.execute(() -> {
            try {
                quiesce();
                streamMode = false;
                log("Scan dihentikan");
                emitConnection(true, null, false);
                call.resolve(ok(true, "Scan dihentikan"));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal menghentikan scan: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void updateSettings(PluginCall call) {
        try {
            // Bentuk baru: { settings: {...} }. Bentuk lama: argumen datar.
            JSObject incoming = call.getObject("settings");
            if (incoming == null) {
                incoming = new JSObject();
                for (String k : new String[]{"activeAntennas", "password", "tid", "checkAnt",
                        "beep", "powerOnce", "power"}) {
                    JSObject v = call.getObject(k);
                    if (v != null) incoming.put(k, v);
                }
                if (call.getArray("antennas") != null) {
                    incoming.put("antennas", call.getArray("antennas"));
                }
                if (call.getArray("powerList") != null) {
                    incoming.put("powerList", call.getArray("powerList"));
                }
                for (String k : new String[]{"qValue", "session", "target", "scanTime",
                        "retryTimes", "intervalMs"}) {
                    int v = call.getInt(k, -1);
                    if (v >= 0) incoming.put(k, v);
                }
                for (String k : new String[]{"beep", "powerOnce", "checkAnt"}) {
                    Boolean v = call.getBoolean(k, null);
                    if (v != null) incoming.put(k, v);
                }
            }
            if (incoming != null) {
                Iterator<String> it = incoming.keys();
                while (it.hasNext()) {
                    String key = it.next();
                    settings.put(key, incoming.get(key));
                }
            }
            call.resolve(ok(true, "Parameter disimpan"));
        } catch (Exception e) {
            call.reject("Gagal menyimpan parameter: " + e.getMessage());
        }
    }

    @PluginMethod
    public void applySettings(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                applySettingsInternal();
                call.resolve(ok(true, applySummary));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal menerapkan setting: " + e.getMessage()));
            }
        });
    }

    private void applySettingsInternal() {
        if (lib == null) return;
        List<String> sent = new ArrayList<>();
        List<String> failed = new ArrayList<>();
        int mask = antennaMask();

        // Parameter harus lebih dulu karena SetAntenna membaca MaxAntennaNum.
        buildInventoryParameter();

        int setOnce = boolOf(settings.get("powerOnce"), true) ? 1 : 0;
        try {
            int ret = lib.SetAntenna((byte) setOnce, mask);
            if (ret == 0) {
                sent.add("SetAntenna(0x" + Integer.toHexString(mask) + ")");
            } else {
                failed.add("SetAntenna 0x" + String.format("%02X", ret & 0xff));
            }
        } catch (Throwable e) {
            failed.add("SetAntenna: " + e.getMessage());
        }

        try {
            int len = resolvePowerLen();
            byte[] power = new byte[len];
            for (int i = 0; i < len; i++) power[i] = (byte) powerFor(i);
            int ret = lib.SetRfPowerByAnt(power);
            if (ret == 0) {
                sent.add("SetRfPowerByAnt(len " + len + ")");
            } else {
                failed.add("SetRfPowerByAnt 0x" + String.format("%02X", ret & 0xff));
            }
        } catch (Throwable e) {
            failed.add("SetRfPowerByAnt: " + e.getMessage());
        }

        Object beepOn = settings.get("beep");
        if (beepOn instanceof Boolean) {
            boolean b = (Boolean) beepOn;
            int ret = lib.SetBeepNotification(b ? 1 : 0);
            if (ret == 0) {
                sent.add("SetBeepNotification(" + (b ? 1 : 0) + ")");
            } else {
                failed.add("SetBeepNotification 0x" + String.format("%02X", ret & 0xff));
            }
        }

        // Retry times (match RS UMUM)
        if (settings.get("retryTimes") instanceof Number) {
            int retry = intOf(settings.get("retryTimes"), 3);
            try {
                int ret = lib.SetRetryTimes((byte) retry);
                if (ret == 0) {
                    sent.add("SetRetryTimes(" + retry + ")");
                } else {
                    failed.add("SetRetryTimes 0x" + String.format("%02X", ret & 0xff));
                }
            } catch (Throwable e) {
                failed.add("SetRetryTimes: " + e.getMessage());
            }
        }

        if (boolOf(settings.get("checkAnt"), false)) {
            int ret = lib.SetCheckAnt((byte) 1);
            if (ret == 0) {
                sent.add("SetCheckAnt(1)");
            } else {
                failed.add("SetCheckAnt 0x" + String.format("%02X", ret & 0xff));
            }
        }

        JSONObject region = (JSONObject) settings.get("region");
        if (region != null && region.has("band")) {
            int ret = lib.SetRegion(region.optInt("band", 1),
                    region.optInt("maxIdx", 0), region.optInt("minIdx", 0));
            if (ret == 0) {
                sent.add("SetRegion(" + region.optInt("band", 1) + ")");
            } else {
                failed.add("SetRegion 0x" + String.format("%02X", ret & 0xff));
            }
        }

        // Q dan Session lewat CFG9. Berbeda dari SetQS pada DLL desktop yang
        // selalu 0xEE, SetCfgParameter adalah jalur resmi SDK ini.
        if (settings.get("qValue") instanceof Number) {
            try {
                byte[] cfg = new byte[]{(byte) qValue(), (byte) intOf(settings.get("session"), 0)};
                int ret = lib.SetCfgParameter((byte) 1, (byte) 9, cfg, cfg.length);
                if (ret == 0) {
                    sent.add("CFG9 Q/Session");
                } else {
                    failed.add("CFG9 0x" + String.format("%02X", ret & 0xff));
                }
            } catch (Throwable e) {
                failed.add("CFG9: " + e.getMessage());
            }
        }

        buildInventoryParameter();
        applySummary = sent.size() + " parameter dikirim"
                + (failed.isEmpty() ? "" : ", " + failed.size() + " gagal: "
                + String.join(", ", failed));
        log("Terapkan setting: " + applySummary);
    }

    /** Cari panjang SetRfPowerByAnt mana yang diterima firmware. */
    private int resolvePowerLen() {
        if (lib == null) return powerLen;
        int total = Math.max(1, Math.min(MAX_ANTENNAS, antennaNum));
        for (int n : POWER_LENS) {
            try {
                byte[] probe = new byte[n];
                Arrays.fill(probe, (byte) 20);
                if (lib.SetRfPowerByAnt(probe) == 0) {
                    if (powerLen != n) {
                        log("Panjang SetRfPowerByAnt diterima: " + n);
                    }
                    powerLen = n;
                    return n;
                }
            } catch (Throwable ignored) {
            }
        }
        return powerLen;
    }

    @PluginMethod
    public void beep(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib != null) lib.SetBeepNotification(1);
                call.resolve(ok(true, "Beep"));
            } catch (Throwable e) {
                call.resolve(ok(false, String.valueOf(e.getMessage())));
            }
        });
    }

    @PluginMethod
    public void setBeep(PluginCall call) {
        final boolean enabled = call.getBoolean("enabled", true);
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                int ret = lib.SetBeepNotification(enabled ? 1 : 0);
                if ((ret & 0xff) == 0) {
                    settings.put("beep", enabled);
                    call.resolve(ok(true, enabled ? "Beep aktif" : "Beep mati"));
                } else {
                    call.resolve(ok(false, "SetBeepNotification 0x" + String.format("%02X", ret & 0xff)));
                }
            } catch (Throwable e) {
                call.resolve(ok(false, String.valueOf(e.getMessage())));
            }
        });
    }

    @PluginMethod
    public void detectAntennas(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                int[] ports = physicalPorts();
                JSONArray active = new JSONArray();

                // Deteksi via return loss: non-destruktif, daya reader tidak diubah.
                int[] detected = detectAntennasByReturnLoss();
                boolean supported = detected.length > 0;

                JSONArray newAntennas = new JSONArray();
                for (int i = 0; i < MAX_ANTENNAS; i++) newAntennas.put(false);

                if (supported) {
                    for (int p : detected) {
                        active.put(p);
                        newAntennas.put(p, true);
                    }
                    log("Deteksi return loss: port " + java.util.Arrays.toString(plusOne(detected)) + " tersambung");
                } else {
                    // Fallback: pakai port yang ada tag-nya saat scan terakhir.
                    for (int p : lastTagAntennas()) {
                        active.put(p);
                        newAntennas.put(p, true);
                    }
                    if (active.length() > 0) {
                        log("Return loss tidak didukung, memakai port dari tag terakhir: "
                                + java.util.Arrays.toString(plusOne(lastTagAntennas())));
                    } else {
                        for (int p : ports) newAntennas.put(p, true);
                        log("Return loss tidak didukung dan belum ada tag, aktifkan semua port");
                    }
                }
                settings.put("antennas", newAntennas);
                applyUniformPower();

                JSObject r = ok(true, "Deteksi selesai");
                r.put("active", active);
                r.put("antennas", newAntennas);
                r.put("antennaNum", antennaNum);
                r.put("method", supported ? "return-loss" : "fallback");
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Deteksi antena gagal: " + e.getMessage()));
            }
        });
    }

    // Internal auto-detect untuk dipanggil saat connect (tanpa callback UI)
    private static byte[] freqBytes(int khz) {
        return new byte[]{
                (byte) ((khz >> 24) & 0xFF),
                (byte) ((khz >> 16) & 0xFF),
                (byte) ((khz >> 8) & 0xFF),
                (byte) (khz & 0xFF)
        };
    }

    /**
     * Deteksi antena tersambung lewat return loss, sama seperti RS UMUM.
     * Tidak mengubah daya reader, jadiSetting reader tidak rusak.
     * Ambang >= 3 dB berarti port tersambung.
     */
    private int[] detectAntennasByReturnLoss() {
        int[] ports = physicalPorts();
        int[] found = new int[ports.length];
        int n = 0;
        for (int p : ports) {
            byte[] out = new byte[1];
            try {
                int ret = lib.MeasureReturnLoss(freqBytes(920750), (byte) p, out);
                if (ret == 0 && (out[0] & 0xFF) >= 3) {
                    found[n++] = p;
                }
            } catch (Throwable ignored) {
            }
        }
        int[] res = new int[n];
        System.arraycopy(found, 0, res, 0, n);
        return res;
    }

    /**
     * Daya harus seragam di semua port aktif. Port non-aktif 0 dBm, bit 0x80
     * = set once (tidak disimpan di flash), sama seperti RS UMUM.
     */
    private void applyUniformPower() {
        if (lib == null) return;
        try {
            int len = resolvePowerLen();
            int pwr = clampPower(intOf(settings.get("power"), 33));
            JSONArray ant = (JSONArray) settings.get("antennas");
            byte[] powers = new byte[len];
            for (int i = 0; i < len; i++) {
                boolean on = ant != null && i < ant.length() && boolOf(ant.opt(i), false);
                powers[i] = (byte) ((on ? pwr : 0) | 0x80);
            }
            int ret = lib.SetRfPowerByAnt(powers);
            log("Daya seragam dikirim ret=0x" + String.format("%02X", ret & 0xff)
                    + " (" + pwr + " dBm per port aktif)");
        } catch (Throwable e) {
            log("Gagal kirim daya seragam: " + e.getMessage());
        }
    }

    private void detectAntennasInternal() {
        if (lib == null) return;
        try {
            int[] detected = detectAntennasByReturnLoss();
            int[] ports = physicalPorts();

            JSONArray newAntennas = new JSONArray();
            for (int i = 0; i < MAX_ANTENNAS; i++) newAntennas.put(false);

            JSONArray active = new JSONArray();
            if (detected.length > 0) {
                for (int p : detected) {
                    newAntennas.put(p, true);
                    active.put(p);
                }
                log("Auto-detek (return loss): port " + java.util.Arrays.toString(plusOne(detected))
                        + " tersambung");
            } else {
                // Tidak ada port terukur: aktifkan semua supaya scan tetap menutup semua port.
                for (int p : ports) newAntennas.put(p, true);
                log("Auto-detek: return loss tidak terbaca, aktifkan semua " + ports.length + " port");
            }
            settings.put("antennas", newAntennas);

            // Daya seragam ke port aktif supaya semua port benar-benar bisa baca tag.
            applyUniformPower();

            JSObject ev = new JSObject();
            ev.put("active", active);
            ev.put("antennaNum", antennaNum);
            ev.put("antennas", newAntennas);
            notifyListeners(EV_ANTENNAS, ev);
        } catch (Throwable e) {
            log("Auto-detek antena gagal: " + e.getMessage());
            try {
                int[] ports = physicalPorts();
                JSONArray all = new JSONArray();
                for (int i = 0; i < ports.length; i++) all.put(i, true);
                settings.put("antennas", all);
                applyUniformPower();
                JSObject ev = new JSObject();
                ev.put("active", new JSONArray());
                ev.put("antennaNum", antennaNum);
                ev.put("antennas", all);
                notifyListeners(EV_ANTENNAS, ev);
            } catch (Throwable ignored) {}
        }
    }

    private static int[] plusOne(int[] arr) {
        int[] out = new int[arr.length];
        for (int i = 0; i < arr.length; i++) out[i] = arr[i] + 1;
        return out;
    }

    @PluginMethod
    public void readAntennaPower(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                byte[] buf = lib.GetRfPowerByAnt();
                if (buf == null) {
                    call.resolve(ok(false, "GetRfPowerByAnt tidak mengembalikan data"));
                    return;
                }
                JSONArray power = new JSONArray();
                for (byte b : buf) power.put(clampPower(b & 0x7f));
                JSObject r = ok(true, "OK");
                r.put("power", power);
                r.put("length", buf.length);
                r.put("antennaNum", buf.length);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca daya antena: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void measureReturnLoss(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                double mhz = call.getDouble("freqMhz", 920.125);
                int khz = (int) Math.round(mhz * 1000);
                byte[] freq = new byte[]{
                        (byte) ((khz >> 24) & 0xff), (byte) ((khz >> 16) & 0xff),
                        (byte) ((khz >> 8) & 0xff), (byte) (khz & 0xff)};
                JSONArray results = new JSONArray();
                int total = Math.max(1, Math.min(MAX_ANTENNAS, antennaNum));
                for (int a = 0; a < total; a++) {
                    byte[] loss = new byte[1];
                    int ret = lib.MeasureReturnLoss(freq, (byte) a, loss);
                    JSObject row = new JSObject();
                    row.put("ant", a + 1);
                    row.put("ret", ret);
                    row.put("loss", ret == 0 ? (loss[0] & 0xff) : JSONObject.NULL);
                    results.put(row);
                }
                JSObject r = ok(true, "OK");
                r.put("results", results);
                r.put("freq", mhz);
                r.put("antennaNum", total);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal mengukur return loss: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void getReaderInfo(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                byte[] ver = new byte[2];
                byte[] power = new byte[1];
                byte[] band = new byte[1];
                byte[] maxFre = new byte[1];
                byte[] minFre = new byte[1];
                byte[] beepEn = new byte[1];
                byte[] spare = new byte[8];
                int[] ant = new int[1];
                int ret = lib.GetUHFInformation(ver, power, band, maxFre, minFre,
                        beepEn, spare, ant);
                JSObject r = ok(true, "OK");
                r.put("ret", ret);
                r.put("version", bytesToHex(ver));
                r.put("readerType", readerType);
                r.put("antennaNum", antennaNum);
                r.put("band", band[0] & 0xff);
                r.put("power", power[0] & 0xff);
                r.put("maxFreq", maxFre[0] & 0xff);
                r.put("minFreq", minFre[0] & 0xff);
                r.put("beep", beepEn[0] & 0xff);
                r.put("antMask", ant[0]);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca info reader: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void getReaderIdentity(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                byte[] ver = new byte[2];
                byte[] ex10 = new byte[2];
                int ret = lib.GetEx10Version(ver, ex10);
                JSObject r = ok(true, "OK");
                r.put("ret", ret);
                r.put("version", bytesToHex(ver));
                r.put("readerType", bytesToHex(ex10));
                r.put("serial", lib.GetDeviceID());
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca identitas reader: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void readRegion(PluginCall call) {
        io.execute(() -> readCfgTriple(call, "region"));
    }

    private void readCfgTriple(PluginCall call, String label) {
        try {
            if (lib == null) {
                call.resolve(ok(false, "Reader tidak terhubung"));
                return;
            }
            int[] band = new int[1];
            int[] maxFre = new int[1];
            int[] minFre = new int[1];
            int ret = lib.GetExtRegion(band, maxFre, minFre);
            JSObject r = ok(true, "OK");
            r.put("ret", ret);
            r.put("band", band[0]);
            r.put("maxIdx", maxFre[0]);
            r.put("minIdx", minFre[0]);
            call.resolve(r);
        } catch (Throwable e) {
            call.resolve(ok(false, "Gagal membaca " + label + ": " + e.getMessage()));
        }
    }

    @PluginMethod
    public void readReadParameter(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                byte[] data = new byte[32];
                int[] len = new int[1];
                int ret = lib.GetCfgParameter((byte) 7, data, len);
                JSObject r = ok(true, "OK");
                r.put("ret", ret);
                r.put("hex", bytesToHex(Arrays.copyOf(data, Math.max(0, len[0]))));
                r.put("interval", len[0] > 0 ? data[0] & 0xff : 0);
                r.put("dwellTime", len[0] > 1 ? data[1] & 0xff : 0);
                r.put("count", len[0] > 2 ? data[2] & 0xff : 0);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca parameter scan: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void readQs(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                byte[] data = new byte[8];
                int[] len = new int[1];
                int ret = lib.GetCfgParameter((byte) 9, data, len);
                JSObject r = ok(true, "OK");
                r.put("ret", ret);
                r.put("hex", bytesToHex(Arrays.copyOf(data, Math.max(0, len[0]))));
                r.put("q", len[0] > 0 ? data[0] & 0xff : 0);
                r.put("session", len[0] > 1 ? data[1] & 0xff : 0);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca Q/Session: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void readDrm(PluginCall call) {
        io.execute(() -> readCfg(call, 31, "DRM"));
    }

    @PluginMethod
    public void readDwellTime(PluginCall call) {
        io.execute(() -> readCfg(call, 7, "Dwell time"));
    }

    private void readCfg(PluginCall call, int cfgNo, String label) {
        try {
            if (lib == null) {
                call.resolve(ok(false, "Reader tidak terhubung"));
                return;
            }
            byte[] data = new byte[64];
            int[] len = new int[1];
            int ret = lib.GetCfgParameter((byte) cfgNo, data, len);
            JSObject r = ok(true, "OK");
            r.put("ret", ret);
            r.put("hex", bytesToHex(Arrays.copyOf(data, Math.max(0, len[0]))));
            call.resolve(r);
        } catch (Throwable e) {
            call.resolve(ok(false, "Gagal membaca " + label + ": " + e.getMessage()));
        }
    }

    @PluginMethod
    public void readTag(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                String epc = call.getString("epc", "");
                int mem = call.getInt("mem", 1);
                int wordPtr = call.getInt("wordPtr", 0);
                int num = call.getInt("num", 1);
                byte[] password = passwordBytes(call.getString("password", "00000000"));
                // SDK mengembalikan "FF" (bukan null) kalau panjang EPC salah.
                String data = lib.ReadDataByEPC(epc, (byte) mem, (byte) wordPtr,
                        (byte) num, password);
                boolean valid = data != null && !"FF".equals(data) && !data.isEmpty();
                JSObject r = ok(valid, valid ? "OK" : "Reader tidak mengembalikan data");
                r.put("data", data);
                call.resolve(r);
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal membaca tag: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void writeTag(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                String epc = call.getString("epc", "");
                int mem = call.getInt("mem", 1);
                int wordPtr = call.getInt("wordPtr", 0);
                byte[] password = passwordBytes(call.getString("password", "00000000"));
                String data = call.getString("data", "");
                int ret = lib.WriteDataByEPC(epc, (byte) mem, (byte) wordPtr, password, data);
                call.resolve(ok(ret == 0,
                        ret == 0 ? "Data ditulis" : "Gagal menulis: " + returnDesc(ret)));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal menulis tag: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void writeEpc(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                String epc = call.getString("epc", "");
                byte[] password = passwordBytes(call.getString("password", "00000000"));
                int ret = lib.WriteEPC(epc, password);
                call.resolve(ok(ret == 0,
                        ret == 0 ? "EPC ditulis" : "Gagal menulis EPC: " + returnDesc(ret)));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal menulis EPC: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void lockTag(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                // Lock/Kill menerima password sebagai String 8 karakter hex.
                String password = call.getString("password", "00000000");
                int ret = lib.Lock(call.getString("epc", ""),
                        (byte) call.getInt("select", 0x02).intValue(),
                        (byte) call.getInt("setProtect", 0x01).intValue(),
                        password);
                call.resolve(ok(ret == 0,
                        ret == 0 ? "Tag dikunci" : "Gagal lock: " + returnDesc(ret)));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal lock tag: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void killTag(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                int ret = lib.Kill(call.getString("epc", ""),
                        call.getString("password", "00000000"));
                call.resolve(ok(ret == 0,
                        ret == 0 ? "Tag dimatikan" : "Gagal kill: " + returnDesc(ret)));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal kill tag: " + e.getMessage()));
            }
        });
    }

    @PluginMethod
    public void saveToFlash(PluginCall call) {
        io.execute(() -> {
            try {
                if (lib == null) {
                    call.resolve(ok(false, "Reader tidak terhubung"));
                    return;
                }
                // powerOnce = false -> tersimpan ke flash reader.
                settings.put("powerOnce", false);
                buildInventoryParameter();
                int len = resolvePowerLen();
                byte[] power = new byte[len];
                for (int i = 0; i < len; i++) power[i] = (byte) powerFor(i);
                int ret = lib.SetRfPowerByAnt(power);
                call.resolve(ok(ret == 0,
                        ret == 0 ? "Pengaturan disimpan" : "Gagal menyimpan: " + returnDesc(ret)));
            } catch (Throwable e) {
                call.resolve(ok(false, "Gagal menyimpan ke flash: " + e.getMessage()));
            }
        });
    }

    // --- Internal -----------------------------------------------------------

    private void readIdentity() {
        try {
            byte[] ver = new byte[2];
            byte[] ex10 = new byte[2];
            if (lib.GetEx10Version(ver, ex10) == 0) {
                readerType = bytesToHex(ex10);
                version = bytesToHex(ver);
                log("Tipe reader 0x" + readerType);
            }
        } catch (Throwable ignored) {
        }
    }

    /**
     * Jumlah port diambil dari panjang byte[] hasil GetRfPowerByAnt, bukan dari
     * ReaderType.ini. Di reader UHF3180M file INI menulis 1 padahal hardware
     * punya 4 port, jadi API reader yang jadi acuan.
     */
    private void detectAntennaCount() {
        try {
            byte[] powers = lib.GetRfPowerByAnt();
            if (powers != null && powers.length >= 1 && powers.length <= MAX_ANTENNAS) {
                antennaNum = powers.length;
                antennaNumDetected = true;
                log("Jumlah port antena terdeteksi: " + antennaNum);
            }
        } catch (Throwable e) {
            log("Gagal mendeteksi jumlah antena: " + e.getMessage());
        }
        if (antennaNum < 1) antennaNum = 4;
    }

    /**
     * Baca setting aktual dari reader (power per antena, region, session, q, target, scanTime, beep, dll)
     * dan update local settings agar UI menampilkan nilai aktual reader.
     */
    private void readSettingsFromReader() {
        if (lib == null) return;
        try {
            // 1. Baca power per antena
            byte[] powers = lib.GetRfPowerByAnt();
            if (powers != null && powers.length >= 1) {
                JSONArray powerList = new JSONArray();
                for (byte p : powers) {
                    powerList.put(clampPower(p & 0x7F));
                }
                settings.put("powerList", powerList);
                // Update default power juga
                int firstPower = 0;
                for (byte p : powers) {
                    int v = clampPower(p & 0x7F);
                    if (v > 0) { firstPower = v; break; }
                }
                if (firstPower > 0) settings.put("power", firstPower);
                log("Power per antena terbaca: " + powerList.toString());
            }

            // 2. Baca region
            try {
                int[] band = new int[1];
                int[] maxFre = new int[1];
                int[] minFre = new int[1];
                int ret = lib.GetExtRegion(band, maxFre, minFre);
                if (ret == 0) {
                    JSONObject region = new JSONObject();
                    region.put("band", band[0]);
                    region.put("maxIdx", maxFre[0]);
                    region.put("minIdx", minFre[0]);
                    settings.put("region", region);
                    log("Region terbaca: band=" + band[0] + " max=" + maxFre[0] + " min=" + minFre[0]);
                }
            } catch (Throwable ignored) {}

            // 3. Baca parameter inventory (session, q, target, scanTime)
            try {
                byte[] data = new byte[32];
                int[] len = new int[1];
                int ret = lib.GetCfgParameter((byte) 7, data, len);
                if (ret == 0 && len[0] >= 3) {
                    settings.put("session", data[0] & 0xFF);
                    settings.put("qValue", data[1] & 0xFF);
                    settings.put("target", data[2] & 0xFF);
                    if (len[0] > 3) settings.put("scanTime", data[3] & 0xFF);
                    log("Inventory param terbaca: session=" + (data[0]&0xFF) + " q=" + (data[1]&0xFF) + " target=" + (data[2]&0xFF));
                }
            } catch (Throwable ignored) {}

            // 4. Baca retry times
            try {
                byte[] retry = new byte[1];
                int ret = lib.GetRetryTimes(retry);
                if (ret == 0) {
                    settings.put("retryTimes", retry[0] & 0xFF);
                    log("Retry times terbaca: " + (retry[0] & 0xFF));
                }
            } catch (Throwable ignored) {}

            // 6. Baca Q/Session via CFG9
            try {
                byte[] data = new byte[8];
                int[] len = new int[1];
                int ret = lib.GetCfgParameter((byte) 9, data, len);
                if (ret == 0 && len[0] >= 2) {
                    settings.put("qValue", data[0] & 0xFF);
                    settings.put("session", data[1] & 0xFF);
                    log("CFG9 Q/Session terbaca: q=" + (data[0]&0xFF) + " session=" + (data[1]&0xFF));
                }
            } catch (Throwable ignored) {}

            log("Setting dari reader berhasil dibaca dan disinkronkan ke aplikasi");
        } catch (Throwable e) {
            log("Gagal baca setting dari reader: " + e.getMessage());
        }
    }

    private void startPollLoop() {
        if (pollTask != null) pollTask.cancel(false);
        scanning.set(true);
        streamMode = false;
        pollCursor.set(0);
        buildInventoryParameter();
        emitConnection(true, null, true);
        // Fallback poll harus tetap cepat: jeda antar siklus dihitung dalam ms,
        // bukan detik, supaya tidak ada 1 detik reader menganggur tiap port.
        long delayMs = Math.max(20, Math.min(1000, intOf(settings.get("intervalMs"), 0) * 1000L / 4));
        pollTask = scheduler.scheduleWithFixedDelay(() -> {
            if (!scanning.get()) return;
            try {
                inventoryOnce();
            } catch (Throwable e) {
                log("Poll error: " + e.getMessage());
            }
        }, 0, delayMs, TimeUnit.MILLISECONDS);
    }

    /**
     * Satu siklus inventori: satu port per detik. Session 253/254/255 membuat
     * reader mengabaikan pemilihan port, jadi mode itu memakai antenna 0 dan
     * mengunduh semua port sekaligus.
     */
    private void inventoryOnce() {
        if (lib == null) return;
        int session = perPortSession();
        int q = qValue();
        int tgt = target();
        int st = scanTime();

        if (sessionIsReaderMultiplexed()) {
            // antenna 0 = reader memilih sendiri port-portnya.
            List<ReadTag> tags = new ArrayList<>();
            int ret = lib.Inventory((byte) session, (byte) q, (byte) 0, (byte) 0,
                    (byte) 0, (byte) tgt, (byte) st, tags);
            lastData = "reader-multiplex: " + tags.size() + " tag (ret 0x"
                    + String.format("%02X", ret & 0xff) + ")";
            if (isAccepted(ret)) for (ReadTag t : tags) addTag(t);
            return;
        }

        int[] ports = activePorts();
        if (ports.length == 0) return;
        // Satu tick = satu siklus penuh semua port aktif, bukan cuma satu port.
        for (int port : ports) {
            List<ReadTag> tags = new ArrayList<>();
            int ret = lib.Inventory((byte) session, (byte) q, (byte) 0, (byte) 0,
                    (byte) (port | 0x80), (byte) tgt, (byte) st, tags);
            if (isAccepted(ret) && !tags.isEmpty()) {
                lastData = "port " + (port + 1) + ": " + tags.size() + " tag (ret 0x"
                        + String.format("%02X", ret & 0xff) + ")";
                for (ReadTag t : tags) addTag(t);
            }
        }
    }

    private static boolean isAccepted(int ret) {
        int code = ret & 0xff;
        // 0x00 sukses; 0x01 selesai sebelum scan time habis, tag tetap sah.
        return code == 0x00 || code == 0x01;
    }

    /** Terjemahan kode balik mengikuti tabel di manual CReader_Uhf. */
    private static String returnDesc(int ret) {
        switch (ret & 0xff) {
            case 0x00: return "Sukses";
            case 0x01: return "No find tag";
            case 0x05: return "Access password error";
            case 0x09: return "Kill password error";
            case 0x0a: return "Kill password all-zero tidak valid";
            case 0x0b: return "Tag tidak mendukung perintah ini";
            case 0x0c: return "Access password all-zero tidak valid";
            case 0x0d: return "Gagal mengunci tag yang sudah terkunci";
            case 0x0e: return "Gagal membuka tag yang terkunci";
            case 0x10: return "Sebagian byte tag terkunci";
            case 0x11: return "Operasi lock gagal";
            case 0x12: return "Tag sudah terkunci";
            case 0x13: return "Gagal menyimpan parameter, tetap berlaku sampai reader mati";
            case 0x14: return "Modifikasi gagal";
            case 0xf8: return "Error pada deteksi antena";
            case 0xf9: return "Operasi gagal";
            case 0xfa: return "Tag terdeteksi tapi komunikasi buruk";
            case 0xfb: return "Tidak ada tag";
            case 0xfc: return "Reader mengembalikan error kode tag";
            case 0xfd: return "Panjang perintah salah";
            case 0xfe: return "Perintah tidak dikenal";
            case 0xff: return "Parameter salah";
            case 0x30: return "Komunikasi error";
            default: return "Kode 0x" + String.format("%02X", ret & 0xff);
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            quiesce();
            if (lib != null) {
                lib.DisConnect();
                lib = null;
            }
        } catch (Throwable ignored) {
        }
        io.shutdownNow();
        scheduler.shutdownNow();
        super.handleOnDestroy();
    }
}
