package ru.torp.penreader;

import android.Manifest;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.video.FallbackStrategy;
import androidx.camera.video.FileOutputOptions;
import androidx.camera.video.PendingRecording;
import androidx.camera.video.Quality;
import androidx.camera.video.QualitySelector;
import androidx.camera.video.Recorder;
import androidx.camera.video.Recording;
import androidx.camera.video.VideoCapture;
import androidx.camera.video.VideoRecordEvent;
import androidx.camera.view.PreviewView;

import com.google.common.util.concurrent.ListenableFuture;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import ru.torp.penreader.core.Trajectory;

public class MainActivity extends ComponentActivity {
    private static final long MAX_RECORD_MS = 30_000;
    private static final float[] STRETCH = {1f, 1.5f, 2f};

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());

    private PreviewView preview;
    private TextView status, result;
    private TrajectoryView trajectory;
    private Button record, gallery, ai, language, torch;
    private LinearLayout adjust;

    private VideoCapture<Recorder> capture;
    private Camera camera;
    private Recording recording;
    private boolean torchOn, busy;
    private final Runnable autoStop = () -> {
        if (recording != null) recording.stop();
    };

    private File video;
    private List<Trajectory.Sample> samples;
    private List<Trajectory.Line> lines;
    private int turns, stretch;
    private boolean mirror;
    private String offlineText = "", aiText = "";
    /** Номер текущего видео: ответы по старому видео не показываются. */
    private int generation;

    private ActivityResultLauncher<String[]> permissions;
    private ActivityResultLauncher<String> picker;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        buildUi();
        permissions = registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(),
                granted -> startCamera());
        picker = registerForActivityResult(new ActivityResultContracts.GetContent(), this::onPicked);
        if (has(Manifest.permission.CAMERA)) {
            startCamera();
        } else {
            permissions.launch(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO});
        }
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }

    private boolean has(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(12, 16, 28));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });

        status = text(14, Color.rgb(252, 163, 17));
        status.setText("Наведите камеру на руку с ручкой сверху, со стороны пишущего, и нажмите «Записать».");
        root.addView(status, new LinearLayout.LayoutParams(-1, -2));

        FrameLayout stage = new FrameLayout(this);
        preview = new PreviewView(this);
        preview.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        stage.addView(preview, new FrameLayout.LayoutParams(-1, -1));
        trajectory = new TrajectoryView(this);
        trajectory.setVisibility(View.GONE);
        stage.addView(trajectory, new FrameLayout.LayoutParams(-1, dp(170), Gravity.BOTTOM));
        root.addView(stage, new LinearLayout.LayoutParams(-1, 0, 1));

        result = text(18, Color.WHITE);
        result.setTextIsSelectable(true);
        ScrollView scroll = new ScrollView(this);
        scroll.addView(result);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, dp(130)));

        adjust = row(root);
        button(adjust, "Повернуть", v -> { turns = (turns + 1) % 4; rebuild(); });
        button(adjust, "Отразить", v -> { mirror = !mirror; rebuild(); });
        button(adjust, "Высота", v -> { stretch = (stretch + 1) % STRETCH.length; rebuild(); });
        button(adjust, "Копия", v -> copyText());
        adjust.setVisibility(View.GONE);

        LinearLayout main = row(root);
        record = button(main, "● Записать", v -> toggleRecording());
        gallery = button(main, "Из галереи", v -> picker.launch("video/*"));
        ai = button(main, "Нейросеть", v -> askAi());

        LinearLayout extra = row(root);
        language = button(extra, "Язык: РУ", v -> {
            boolean ru = !prefs().getString("lang", "ru").equals("ru");
            prefs().edit().putString("lang", ru ? "ru" : "en-US").apply();
            updateLanguageButton();
            rebuild();
        });
        torch = button(extra, "Свет", v -> {
            if (camera == null || !camera.getCameraInfo().hasFlashUnit()) return;
            torchOn = !torchOn;
            camera.getCameraControl().enableTorch(torchOn);
        });
        button(extra, "Настройки", v -> showSettings());
        updateLanguageButton();
        setContentView(root);
    }

    private TextView text(int sp, int color) {
        TextView t = new TextView(this);
        t.setTextSize(sp);
        t.setTextColor(color);
        t.setPadding(dp(12), dp(8), dp(12), dp(8));
        return t;
    }

    private LinearLayout row(LinearLayout parent) {
        LinearLayout row = new LinearLayout(this);
        parent.addView(row, new LinearLayout.LayoutParams(-1, -2));
        return row;
    }

    private Button button(LinearLayout row, String label, View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(onClick);
        row.addView(b, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        return b;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences("settings", MODE_PRIVATE);
    }

    private void updateLanguageButton() {
        language.setText(prefs().getString("lang", "ru").equals("ru") ? "Язык: РУ" : "Язык: EN");
    }

    private void startCamera() {
        if (!has(Manifest.permission.CAMERA)) {
            status.setText("Нет доступа к камере. Можно разобрать видео из галереи.");
            return;
        }
        ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
        future.addListener(() -> {
            try {
                ProcessCameraProvider provider = future.get();
                Preview view = new Preview.Builder().build();
                view.setSurfaceProvider(preview.getSurfaceProvider());
                Recorder recorder = new Recorder.Builder()
                        .setQualitySelector(QualitySelector.from(Quality.HD,
                                FallbackStrategy.higherQualityOrLowerThan(Quality.HD)))
                        .setTargetVideoEncodingBitRate(4_000_000)
                        .build();
                capture = VideoCapture.withOutput(recorder);
                provider.unbindAll();
                CameraSelector selector = provider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)
                        ? CameraSelector.DEFAULT_BACK_CAMERA : CameraSelector.DEFAULT_FRONT_CAMERA;
                camera = provider.bindToLifecycle(this, selector, view, capture);
            } catch (Exception e) {
                status.setText("Камера не запустилась: " + e.getMessage());
            }
        }, getMainExecutor());
    }

    private void toggleRecording() {
        if (recording != null) {
            recording.stop();
            return;
        }
        if (busy) return;
        if (capture == null) {
            startCamera();
            return;
        }
        File target = new File(getCacheDir(), "record-" + System.currentTimeMillis() + ".mp4");
        PendingRecording pending = capture.getOutput()
                .prepareRecording(this, new FileOutputOptions.Builder(target).build());
        if (has(Manifest.permission.RECORD_AUDIO)) pending = pending.withAudioEnabled();
        adjust.setVisibility(View.GONE);
        trajectory.setVisibility(View.GONE);
        result.setText("");
        record.setText("■ Стоп");
        gallery.setEnabled(false);
        ai.setEnabled(false);
        status.setText("Идёт запись (до 30 с). Держите телефон неподвижно, пальцы и ручка крупно.");
        recording = pending.start(getMainExecutor(), event -> {
            if (!(event instanceof VideoRecordEvent.Finalize)) return;
            VideoRecordEvent.Finalize done = (VideoRecordEvent.Finalize) event;
            recording = null;
            ui.removeCallbacks(autoStop);
            record.setText("● Записать");
            gallery.setEnabled(true);
            ai.setEnabled(true);
            if (isDestroyed()) return;
            if (target.length() == 0) {
                status.setText("Запись не получилась, ошибка " + done.getError());
                return;
            }
            useVideo(target, null);
        });
        ui.postDelayed(autoStop, MAX_RECORD_MS);
    }

    private void onPicked(Uri uri) {
        if (uri == null || busy) return;
        setBusy(true);
        status.setText("Открываю видео…");
        worker.execute(() -> {
            try {
                File target = new File(getCacheDir(), "picked-" + System.currentTimeMillis() + ".mp4");
                try (InputStream in = getContentResolver().openInputStream(uri);
                     OutputStream out = new FileOutputStream(target)) {
                    byte[] buffer = new byte[65536];
                    long total = 0;
                    for (int n; (n = in.read(buffer)) > 0; ) {
                        total += n;
                        if (total > 500L * 1024 * 1024) throw new IllegalStateException("Видео больше 500 МБ");
                        out.write(buffer, 0, n);
                    }
                }
                Bitmap first = VideoProcessor.firstFrame(this, Uri.fromFile(target));
                ui.post(() -> {
                    setBusy(false);
                    askPoint(target, first);
                });
            } catch (Exception e) {
                fail("Не удалось открыть видео: " + e.getMessage());
            }
        });
    }

    /** Для чужих видео можно ткнуть в кончик ручки: помогает, когда рука видна не целиком. */
    private void askPoint(File file, Bitmap first) {
        if (first == null) {
            useVideo(file, null);
            return;
        }
        ImageView image = new ImageView(this);
        image.setImageBitmap(first);
        image.setAdjustViewBounds(true);
        image.setScaleType(ImageView.ScaleType.FIT_CENTER);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Коснитесь кончика ручки или пальцев")
                .setView(image)
                .setNegativeButton("Искать руку самому", (d, w) -> useVideo(file, null))
                .create();
        image.setOnTouchListener((v, e) -> {
            if (e.getAction() != MotionEvent.ACTION_UP) return true;
            float scale = Math.min((float) v.getWidth() / first.getWidth(), (float) v.getHeight() / first.getHeight());
            float x = (e.getX() - (v.getWidth() - first.getWidth() * scale) / 2) / (first.getWidth() * scale);
            float y = (e.getY() - (v.getHeight() - first.getHeight() * scale) / 2) / (first.getHeight() * scale);
            if (x < 0 || x > 1 || y < 0 || y > 1) return true;
            dialog.dismiss();
            useVideo(file, new float[]{x, y});
            return true;
        });
        dialog.show();
    }

    private void useVideo(File file, float[] point) {
        File[] old = getCacheDir().listFiles((d, n) -> n.endsWith(".mp4"));
        if (old != null) {
            for (File f : old) {
                if (!f.equals(file)) f.delete();
            }
        }
        video = file;
        samples = null;
        lines = null;
        offlineText = "";
        aiText = "";
        generation++;
        turns = 0;
        stretch = 0;
        mirror = false;
        result.setText("");
        adjust.setVisibility(View.GONE);
        trajectory.setVisibility(View.GONE);
        setBusy(true);
        status.setText("Разбираю движения ручки…");
        worker.execute(() -> {
            try {
                VideoProcessor.Result r = VideoProcessor.process(this, Uri.fromFile(file), point,
                        (done, total) -> ui.post(() ->
                                status.setText("Разбираю движения ручки: " + done * 100 / total + "%")));
                ui.post(() -> {
                    setBusy(false);
                    if (point == null && r.framesWithHand == 0) {
                        status.setText("Руку не нашёл. Снимите крупнее всю кисть или выберите видео из галереи "
                                + "и коснитесь кончика ручки. Нейросеть всё равно можно спросить.");
                    } else {
                        status.setText(r.truncated ? "Разобраны первые " + VideoProcessor.MAX_FRAMES + " кадров."
                                : "Готово. Если буквы лежат боком, нажмите «Повернуть».");
                    }
                    samples = r.samples;
                    rebuild();
                    // в нейросеть видео уходит только по кнопке: запрос может быть платным
                });
            } catch (Exception e) {
                fail(e.getMessage());
            }
        });
    }

    /** Заново строит штрихи из дорожки и распознаёт их на телефоне. */
    private void rebuild() {
        if (samples == null) return;
        lines = Trajectory.build(Trajectory.transform(samples, turns, mirror, STRETCH[stretch]));
        adjust.setVisibility(View.VISIBLE);
        trajectory.setVisibility(View.VISIBLE);
        trajectory.show(lines);
        offlineText = "";
        if (lines.isEmpty()) {
            offlineText = "движений письма не найдено";
            showText();
            return;
        }
        offlineText = "читаю… (в первый раз скачивается модель, нужен интернет)";
        showText();
        List<Trajectory.Line> current = lines;
        String lang = prefs().getString("lang", "ru");
        // отдельный поток: долгий запрос к нейросети не должен задерживать офлайн-чтение
        new Thread(() -> {
            String value;
            try {
                value = InkRecognizer.recognize(current, lang);
                if (value.isEmpty()) value = "не разобрал";
            } catch (Exception e) {
                value = "не получилось: " + e.getMessage();
            }
            String shown = value;
            ui.post(() -> {
                if (current != lines) return;
                offlineText = shown;
                showText();
            });
        }).start();
    }

    private void showText() {
        StringBuilder s = new StringBuilder();
        if (!aiText.isEmpty()) s.append("Нейросеть по видео:\n").append(aiText).append("\n\n");
        s.append("На телефоне по траектории (черновик): ").append(offlineText);
        result.setText(s);
    }

    private void askAi() {
        if (busy) return;
        String key = prefs().getString("key", "");
        if (key.isEmpty()) {
            showSettings();
            return;
        }
        if (video == null || lines == null) {
            Toast.makeText(this, "Сначала запишите или выберите видео", Toast.LENGTH_SHORT).show();
            return;
        }
        boolean astra = prefs().getInt("provider", 0) == 0;
        String base = prefs().getString("base", AiClient.OPENAI_BASE);
        String lang = prefs().getString("lang", "ru");
        File file = video;
        byte[] png = TrajectoryView.png(lines);
        int asked = generation;
        setBusy(true);
        AiClient.Status progress = m -> ui.post(() -> status.setText(m));
        worker.execute(() -> {
            try {
                String answer = astra ? AiClient.openAi(base, key, file, png, lang, progress)
                        : AiClient.gemini(key, file, png, lang, progress);
                ui.post(() -> {
                    setBusy(false);
                    if (asked != generation) return;
                    aiText = answer;
                    status.setText("Готово. Ответ нейросети может быть ошибочным — проверяйте.");
                    showText();
                });
            } catch (Exception e) {
                fail("Нейросеть: " + e.getMessage());
            }
        });
    }

    private void setBusy(boolean value) {
        busy = value;
        record.setEnabled(!value);
        gallery.setEnabled(!value);
        ai.setEnabled(!value);
    }

    private void fail(String message) {
        ui.post(() -> {
            setBusy(false);
            status.setText(message);
        });
    }

    private void copyText() {
        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
        clipboard.setPrimaryClip(ClipData.newPlainText("text", aiText.isEmpty() ? offlineText : aiText));
        Toast.makeText(this, "Скопировано", Toast.LENGTH_SHORT).show();
    }

    private void showSettings() {
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(20), dp(8), dp(20), 0);
        TextView about = new TextView(this);
        about.setText("Самое точное чтение даёт нейросеть, которая смотрит само видео. Видео отправляется "
                + "на её серверы. Нужен ваш API-ключ; в России может понадобиться VPN.");
        form.addView(about);
        Spinner provider = new Spinner(this);
        provider.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item,
                new String[]{"GPT-6.3 Astra (точнее, платно)", "Gemini (есть бесплатный тариф)"}));
        provider.setSelection(prefs().getInt("provider", 0));
        form.addView(provider);
        EditText key = field(form, "API-ключ", prefs().getString("key", ""));
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        EditText base = field(form, "Адрес API OpenAI", prefs().getString("base", AiClient.OPENAI_BASE));
        new AlertDialog.Builder(this)
                .setTitle("Нейросеть")
                .setView(form)
                .setPositiveButton("Сохранить", (d, w) -> prefs().edit()
                        .putInt("provider", provider.getSelectedItemPosition())
                        .putString("key", key.getText().toString().trim())
                        .putString("base", base.getText().toString().trim().replaceAll("/+$", ""))
                        .apply())
                .setNegativeButton("Отмена", null)
                .show();
    }

    private EditText field(LinearLayout form, String hint, String value) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setText(value);
        e.setSingleLine(true);
        form.addView(e);
        return e;
    }
}
