package com.enquiries.sitedraw;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Size;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.nio.ByteOrder;
import java.nio.ShortBuffer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * Full-screen depth view. Shows the ToF depth image with a crosshair, the distance to the
 * centre (median of a small window, smoothed over recent frames) and a button to use it.
 */
public class TofActivity extends Activity {

    private static final int HISTORY = 9;

    private CameraDevice camera;
    private CameraCaptureSession session;
    private ImageReader reader;
    private HandlerThread thread;
    private Handler handler;
    private int sensorOrientation = 90;
    private String cameraId;

    private ImageView depthView;
    private TextView readingText;
    private TextView hintText;
    private Button useButton;

    private final int[] history = new int[HISTORY];
    private int historyCount = 0;
    private int historyPos = 0;
    private volatile int currentMm = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        cameraId = TofMeterPlugin.findDepthCamera(this);
        if (cameraId == null) {
            finishWithError("This phone doesn't let apps use its depth sensor.");
            return;
        }
        buildUi();
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void buildUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        depthView = new ImageView(this);
        depthView.setScaleType(ImageView.ScaleType.FIT_CENTER);
        root.addView(depthView, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(new Crosshair(this), new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.VERTICAL);
        top.setPadding(dp(16), dp(28), dp(16), dp(12));
        top.setBackgroundColor(0x99000000);
        TextView title = new TextView(this);
        title.setText("Phone depth sensor (ToF)");
        title.setTextColor(Color.WHITE);
        title.setTextSize(18);
        hintText = new TextView(this);
        hintText.setText("Hold the back of the phone against one surface and aim the cross at the other. Works best from 0.3 to about 4 m on matt surfaces.");
        hintText.setTextColor(0xFFDDDDDD);
        hintText.setTextSize(14);
        top.addView(title);
        top.addView(hintText);
        FrameLayout.LayoutParams topLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP);
        root.addView(top, topLp);

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(16), dp(12), dp(16), dp(28));
        bottom.setBackgroundColor(0x99000000);
        readingText = new TextView(this);
        readingText.setText("Starting…");
        readingText.setTextColor(Color.WHITE);
        readingText.setTextSize(34);
        readingText.setGravity(Gravity.CENTER);
        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        Button cancel = new Button(this);
        cancel.setText("Cancel");
        cancel.setOnClickListener(v -> { setResult(RESULT_CANCELED); finish(); });
        useButton = new Button(this);
        useButton.setText("Use reading");
        useButton.setEnabled(false);
        useButton.setOnClickListener(v -> {
            int mm = stableReading();
            if (mm <= 0) return;
            Intent data = new Intent();
            data.putExtra("mm", mm);
            setResult(RESULT_OK, data);
            finish();
        });
        LinearLayout.LayoutParams half = new LinearLayout.LayoutParams(0, dp(56), 1f);
        half.setMargins(dp(4), dp(8), dp(4), 0);
        buttons.addView(cancel, half);
        buttons.addView(useButton, new LinearLayout.LayoutParams(half));
        bottom.addView(readingText);
        bottom.addView(buttons);
        root.addView(bottom, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));
        setContentView(root);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (cameraId == null) return;
        thread = new HandlerThread("tof");
        thread.start();
        handler = new Handler(thread.getLooper());
        openCamera();
    }

    @Override
    protected void onPause() {
        closeCamera();
        if (thread != null) {
            thread.quitSafely();
            thread = null;
        }
        super.onPause();
    }

    @SuppressLint("MissingPermission")
    private void openCamera() {
        try {
            CameraManager manager = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            CameraCharacteristics c = manager.getCameraCharacteristics(cameraId);
            Integer orientation = c.get(CameraCharacteristics.SENSOR_ORIENTATION);
            if (orientation != null) sensorOrientation = orientation;
            StreamConfigurationMap map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size[] sizes = map.getOutputSizes(ImageFormat.DEPTH16);
            Size best = sizes[0];
            for (Size s : sizes) if ((long) s.getWidth() * s.getHeight() > (long) best.getWidth() * best.getHeight()) best = s;
            reader = ImageReader.newInstance(best.getWidth(), best.getHeight(), ImageFormat.DEPTH16, 2);
            reader.setOnImageAvailableListener(this::onImage, handler);
            manager.openCamera(cameraId, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice device) { camera = device; startSession(); }
                @Override public void onDisconnected(CameraDevice device) { device.close(); camera = null; }
                @Override public void onError(CameraDevice device, int error) {
                    device.close(); camera = null;
                    runOnUiThread(() -> finishWithError("The depth sensor could not be opened (error " + error + ")."));
                }
            }, handler);
        } catch (Exception e) {
            finishWithError("The depth sensor could not be opened: " + e.getMessage());
        }
    }

    @SuppressWarnings("deprecation")
    private void startSession() {
        try {
            camera.createCaptureSession(Arrays.asList(reader.getSurface()), new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession s) {
                    session = s;
                    try {
                        CaptureRequest.Builder builder = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                        builder.addTarget(reader.getSurface());
                        session.setRepeatingRequest(builder.build(), null, handler);
                    } catch (Exception e) {
                        runOnUiThread(() -> finishWithError("The depth sensor did not start: " + e.getMessage()));
                    }
                }
                @Override public void onConfigureFailed(CameraCaptureSession s) {
                    runOnUiThread(() -> finishWithError("This phone would not stream from its depth sensor."));
                }
            }, handler);
        } catch (Exception e) {
            runOnUiThread(() -> finishWithError("The depth sensor did not start: " + e.getMessage()));
        }
    }

    private void closeCamera() {
        try { if (session != null) session.close(); } catch (Exception ignored) { }
        try { if (camera != null) camera.close(); } catch (Exception ignored) { }
        try { if (reader != null) reader.close(); } catch (Exception ignored) { }
        session = null; camera = null; reader = null;
    }

    // DEPTH16: low 13 bits = range in millimetres, top 3 bits = confidence (0 = full confidence, 1 = none, 2..7 rising).
    private static int range(short s) { return s & 0x1FFF; }
    private static boolean confident(short s) {
        int conf = (s >> 13) & 0x7;
        return conf == 0 || conf >= 5;
    }

    private void onImage(ImageReader r) {
        Image image = null;
        try {
            image = r.acquireLatestImage();
            if (image == null) return;
            int w = image.getWidth(), h = image.getHeight();
            Image.Plane plane = image.getPlanes()[0];
            ShortBuffer buf = plane.getBuffer().order(ByteOrder.nativeOrder()).asShortBuffer();
            int stride = plane.getRowStride() / 2;

            // Distance at the centre: median of confident pixels in a small window.
            int radius = Math.max(2, Math.min(w, h) / 30);
            List<Integer> values = new ArrayList<>();
            for (int y = h / 2 - radius; y <= h / 2 + radius; y++) {
                for (int x = w / 2 - radius; x <= w / 2 + radius; x++) {
                    if (x < 0 || y < 0 || x >= w || y >= h) continue;
                    short s = buf.get(y * stride + x);
                    int mm = range(s);
                    if (mm > 0 && confident(s)) values.add(mm);
                }
            }
            int centre = 0;
            if (values.size() >= 3) {
                Collections.sort(values);
                centre = values.get(values.size() / 2);
            }

            // False-colour picture of the depth image so the user can see what the sensor sees.
            int[] pixels = new int[w * h];
            for (int y = 0; y < h; y++) {
                for (int x = 0; x < w; x++) {
                    short s = buf.get(y * stride + x);
                    int mm = range(s);
                    if (mm == 0 || !confident(s)) { pixels[y * w + x] = 0xFF111111; continue; }
                    float t = Math.min(1f, mm / 5000f);
                    int red = (int) (255 * (1 - t)), blue = (int) (255 * t), green = (int) (180 * (1 - Math.abs(0.5f - t) * 2));
                    pixels[y * w + x] = 0xFF000000 | (red << 16) | (green << 8) | blue;
                }
            }
            Bitmap bmp = Bitmap.createBitmap(pixels, w, h, Bitmap.Config.ARGB_8888);
            Matrix m = new Matrix();
            m.postRotate(sensorOrientation);
            Bitmap rotated = Bitmap.createBitmap(bmp, 0, 0, w, h, m, false);

            final int reading = centre;
            synchronized (history) {
                if (reading > 0) {
                    history[historyPos] = reading;
                    historyPos = (historyPos + 1) % HISTORY;
                    historyCount = Math.min(HISTORY, historyCount + 1);
                }
            }
            currentMm = reading;
            runOnUiThread(() -> updateUi(rotated, reading));
        } catch (Exception ignored) {
        } finally {
            if (image != null) image.close();
        }
    }

    private int stableReading() {
        synchronized (history) {
            if (historyCount < 3) return currentMm;
            int[] copy = Arrays.copyOf(history, historyCount);
            Arrays.sort(copy);
            return copy[copy.length / 2];
        }
    }

    private int spread() {
        synchronized (history) {
            if (historyCount < 3) return Integer.MAX_VALUE;
            int min = Integer.MAX_VALUE, max = 0;
            for (int i = 0; i < historyCount; i++) { min = Math.min(min, history[i]); max = Math.max(max, history[i]); }
            return max - min;
        }
    }

    private void updateUi(Bitmap bmp, int reading) {
        if (depthView == null) return;
        depthView.setImageBitmap(bmp);
        if (reading <= 0) {
            readingText.setText("No reading");
            hintText.setText("Too close, too far, or the surface is shiny, dark or glass. Aim at a matt surface within about 4 m.");
            useButton.setEnabled(false);
            return;
        }
        int mm = stableReading();
        boolean steady = spread() <= Math.max(15, mm / 100);
        readingText.setText(String.format(Locale.UK, "%,d mm", mm));
        hintText.setText(steady ? "Steady. Tap Use reading." : "Hold still…");
        useButton.setEnabled(true);
        useButton.setText(steady ? "Use reading" : "Use anyway");
    }

    private void finishWithError(String message) {
        Intent data = new Intent();
        data.putExtra("error", message);
        setResult(RESULT_CANCELED, data);
        finish();
    }

    /** Crosshair in the middle of the screen. */
    private static class Crosshair extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        Crosshair(Context c) {
            super(c);
            paint.setColor(Color.WHITE);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(4f);
        }
        @Override protected void onDraw(Canvas canvas) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f, r = Math.min(getWidth(), getHeight()) * 0.06f;
            paint.setColor(0x88000000); paint.setStrokeWidth(8f);
            canvas.drawCircle(cx, cy, r, paint);
            paint.setColor(Color.WHITE); paint.setStrokeWidth(4f);
            canvas.drawCircle(cx, cy, r, paint);
            canvas.drawLine(cx - r * 1.6f, cy, cx - r * 0.4f, cy, paint);
            canvas.drawLine(cx + r * 0.4f, cy, cx + r * 1.6f, cy, paint);
            canvas.drawLine(cx, cy - r * 1.6f, cx, cy - r * 0.4f, paint);
            canvas.drawLine(cx, cy + r * 0.4f, cx, cy + r * 1.6f, paint);
        }
    }
}
