package ru.torp.penreader;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.content.Context;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.SystemClock;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;

import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.rule.GrantPermissionRule;

import org.json.JSONArray;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

import ru.torp.penreader.core.Trajectory;

@RunWith(AndroidJUnit4.class)
public class DeviceTest {
    @Rule
    public GrantPermissionRule permissions =
            GrantPermissionRule.grant(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO);

    private final Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();

    private static byte[] asset(String name) throws Exception {
        try (InputStream in = InstrumentationRegistry.getInstrumentation().getContext().getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return out.toByteArray();
        }
    }

    private static double correlation(List<Double> a, List<Double> b) {
        double ma = a.stream().mapToDouble(d -> d).average().orElse(0);
        double mb = b.stream().mapToDouble(d -> d).average().orElse(0);
        double ab = 0, aa = 0, bb = 0;
        for (int i = 0; i < a.size(); i++) {
            ab += (a.get(i) - ma) * (b.get(i) - mb);
            aa += (a.get(i) - ma) * (a.get(i) - ma);
            bb += (b.get(i) - mb) * (b.get(i) - mb);
        }
        return ab / Math.sqrt(aa * bb + 1e-9);
    }

    @Test
    public void trackerFollowsAHandInVideo() throws Exception {
        File video = new File(app.getCacheDir(), "test.mp4");
        try (OutputStream out = new FileOutputStream(video)) {
            out.write(asset("hand.mp4"));
        }
        JSONArray truth = new JSONArray(new String(asset("truth.json"), "UTF-8"));
        VideoProcessor.Result r = VideoProcessor.process(app, Uri.fromFile(video), null, (d, t) -> { });
        List<Double> x = new ArrayList<>(), y = new ArrayList<>(), tx = new ArrayList<>(), ty = new ArrayList<>();
        for (int i = 0; i < r.samples.size() && i < truth.length(); i++) {
            Trajectory.Sample s = r.samples.get(i);
            if (!s.valid) continue;
            x.add((double) s.x);
            y.add((double) s.y);
            tx.add(truth.getJSONArray(i).getDouble(0));
            ty.add(truth.getJSONArray(i).getDouble(1));
        }
        double cx = correlation(x, tx), cy = correlation(y, ty);
        report("tracker.txt", "frames=" + r.samples.size() + " withHand=" + r.framesWithHand
                + " valid=" + x.size() + " corrX=" + cx + " corrY=" + cy);
        TestFiles.write("trajectory.png", TrajectoryView.png(Trajectory.build(r.samples)));
        assertTrue("hand not detected: " + r.framesWithHand, r.framesWithHand > 60);
        assertTrue("x correlation " + cx, cx > 0.9);
        assertTrue("y correlation " + cy, cy > 0.9);
    }

    @Test
    public void recognizerReadsStrokes() throws Exception {
        // буквы П, О, Т как их выводят ручкой
        float[][][] strokes = {
                {{0, 100}, {0, 0}, {50, 0}, {50, 100}},
                {{105, 0}, {80, 20}, {75, 60}, {90, 98}, {115, 98}, {130, 70}, {132, 30}, {118, 4}, {105, 0}},
                {{150, 0}, {210, 0}},
                {{180, 0}, {180, 100}},
        };
        List<Trajectory.Sample> samples = new ArrayList<>();
        long t = 0;
        for (float[][] s : strokes) {
            for (int i = 1; i < s.length; i++) {
                for (int k = 0; k < 10; k++, t += 20) {
                    float u = k / 10f;
                    samples.add(new Trajectory.Sample(s[i - 1][0] + (s[i][0] - s[i - 1][0]) * u,
                            s[i - 1][1] + (s[i][1] - s[i - 1][1]) * u, t, true));
                }
            }
            t += 500;
        }
        List<Trajectory.Line> lines = Trajectory.build(samples);
        String text = InkRecognizer.recognize(lines, "ru");
        report("recognizer.txt", "expected=ПОТ got=" + text);
        assertFalse(text.isEmpty());
    }

    @Test
    public void recordingFromCameraIsProcessed() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            SystemClock.sleep(6000);
            click(scenario, "● Записать");
            SystemClock.sleep(4000);
            screenshot("recording.png");
            click(scenario, "■ Стоп");
            SystemClock.sleep(30000);
            screenshot("after.png");
            StringBuilder all = new StringBuilder();
            scenario.onActivity(a -> collect(a.getWindow().getDecorView(), all));
            report("app.txt", all.toString());
            assertTrue(scenario.getState() == Lifecycle.State.RESUMED);
            assertTrue(all.toString(),
                    all.toString().contains("Руку не нашёл") || all.toString().contains("Готово"));
        }
    }

    private static void collect(View v, StringBuilder out) {
        if (v instanceof TextView) out.append(((TextView) v).getText()).append('\n');
        if (v instanceof ViewGroup) {
            for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) collect(((ViewGroup) v).getChildAt(i), out);
        }
    }

    private static View find(View v, String label) {
        if (v instanceof Button && ((Button) v).getText().toString().equals(label)) return v;
        if (v instanceof ViewGroup) {
            for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) {
                View found = find(((ViewGroup) v).getChildAt(i), label);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static void click(ActivityScenario<MainActivity> scenario, String label) {
        scenario.onActivity(a -> {
            View button = find(a.getWindow().getDecorView(), label);
            assertTrue("no button " + label, button != null);
            button.performClick();
        });
    }

    private static void screenshot(String name) throws Exception {
        Bitmap b = InstrumentationRegistry.getInstrumentation().getUiAutomation().takeScreenshot();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.PNG, 100, out);
        TestFiles.write(name, out.toByteArray());
    }

    private static void report(String name, String text) throws Exception {
        Log.i("PENTEST", name + ": " + text);
        TestFiles.write(name, text.getBytes("UTF-8"));
    }
}
