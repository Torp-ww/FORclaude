package ru.torp.penreader;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Matrix;
import android.media.MediaMetadataRetriever;
import android.net.Uri;

import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker;
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarkerResult;

import org.opencv.android.OpenCVLoader;
import org.opencv.android.Utils;
import org.opencv.core.Mat;
import org.opencv.core.Point;
import org.opencv.imgproc.Imgproc;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import ru.torp.penreader.core.Trajectory;

/** Разбирает видео по кадрам и возвращает дорожку кончика ручки. */
final class VideoProcessor {
    static final int MAX_FRAMES = 900;
    private static final int MAX_SIDE = 720;
    private static final int BATCH = 6;

    interface Progress { void update(int done, int total); }

    static final class Result {
        final List<Trajectory.Sample> samples = new ArrayList<>();
        int framesWithHand;
        boolean truncated;
    }

    private VideoProcessor() {}

    static Bitmap firstFrame(Context context, Uri uri) throws IOException {
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(context, uri);
            return r.getFrameAtTime(0);
        } finally {
            r.release();
        }
    }

    /** manual: точка пера в долях кадра {0..1, 0..1} или null для автопоиска по руке. */
    static Result process(Context context, Uri uri, float[] manual, Progress progress) throws IOException {
        if (!OpenCVLoader.initLocal()) throw new IOException("OpenCV не загрузился");
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        HandLandmarker landmarker = null;
        PenTracker tracker = null;
        try {
            r.setDataSource(context, uri);
            int count = number(r, MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT);
            int durationMs = number(r, MediaMetadataRetriever.METADATA_KEY_DURATION);
            int vw = number(r, MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH);
            int vh = number(r, MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT);
            int rotation = number(r, MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION);
            if (count <= 1 || durationMs <= 0) throw new IOException("Не удалось прочитать видео");

            landmarker = HandLandmarker.createFromOptions(context, HandLandmarker.HandLandmarkerOptions.builder()
                    .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand_landmarker.task").build())
                    .setRunningMode(RunningMode.VIDEO)
                    .setNumHands(2)
                    .setMinHandDetectionConfidence(0.35f)
                    .setMinHandPresenceConfidence(0.35f)
                    .setMinTrackingConfidence(0.35f)
                    .build());

            Result result = new Result();
            int total = Math.min(count, MAX_FRAMES);
            result.truncated = total < count;
            double msPerFrame = (double) durationMs / count;
            MediaMetadataRetriever.BitmapParams params = new MediaMetadataRetriever.BitmapParams();
            params.setPreferredConfig(Bitmap.Config.ARGB_8888);
            Mat rgba = new Mat(), gray = new Mat();
            float[] previousPinch = null;
            long lastTs = -1;

            for (int start = 0; start < total; start += BATCH) {
                if (Thread.currentThread().isInterrupted()) throw new IOException("Отменено");
                List<Bitmap> frames = r.getFramesAtIndex(start, Math.min(BATCH, total - start), params);
                for (int i = 0; i < frames.size(); i++) {
                    Bitmap frame = prepare(frames.get(i), vw, vh, rotation);
                    long ts = Math.max(lastTs + 1, Math.round((start + i) * msPerFrame));
                    lastTs = ts;
                    HandLandmarkerResult hands = landmarker.detectForVideo(new BitmapImageBuilder(frame).build(), ts);
                    float[][] hand = pickHand(hands, frame.getWidth(), frame.getHeight(), previousPinch);
                    if (hand != null) {
                        previousPinch = new float[]{(hand[4][0] + hand[8][0]) / 2, (hand[4][1] + hand[8][1]) / 2};
                        result.framesWithHand++;
                    }
                    if (tracker == null) {
                        tracker = new PenTracker(manual == null ? null
                                : new Point(manual[0] * frame.getWidth(), manual[1] * frame.getHeight()));
                    }
                    Utils.bitmapToMat(frame, rgba);
                    Imgproc.cvtColor(rgba, gray, Imgproc.COLOR_RGBA2GRAY);
                    result.samples.add(tracker.process(gray, hand, ts));
                    frame.recycle();
                }
                progress.update(Math.min(total, start + BATCH), total);
            }
            rgba.release();
            gray.release();
            return result;
        } catch (RuntimeException | UnsatisfiedLinkError e) {
            throw new IOException("Ошибка разбора видео: " + e.getMessage(), e);
        } finally {
            if (tracker != null) tracker.release();
            if (landmarker != null) landmarker.close();
            r.release();
        }
    }

    private static int number(MediaMetadataRetriever r, int key) {
        String s = r.extractMetadata(key);
        if (s == null) return 0;
        try {
            return Integer.parseInt(s);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static Bitmap prepare(Bitmap src, int vw, int vh, int rotation) {
        Matrix m = new Matrix();
        float scale = Math.min(1f, (float) MAX_SIDE / Math.max(src.getWidth(), src.getHeight()));
        m.postScale(scale, scale);
        // если декодер отдал кадр без поворота, поворачиваем сами
        if ((rotation == 90 || rotation == 270) && vw != vh && src.getWidth() == vw && src.getHeight() == vh) {
            m.postRotate(rotation);
        }
        Bitmap out = Bitmap.createBitmap(src, 0, 0, src.getWidth(), src.getHeight(), m, true);
        if (out.getConfig() != Bitmap.Config.ARGB_8888) out = out.copy(Bitmap.Config.ARGB_8888, false);
        if (out != src) src.recycle();
        return out;
    }

    /** Пишущая рука: та, что ближе к прежней, а в начале — с самым плотным щипком. */
    private static float[][] pickHand(HandLandmarkerResult result, int w, int h, float[] previous) {
        float[][] best = null;
        double bestScore = Double.MAX_VALUE;
        for (List<NormalizedLandmark> list : result.landmarks()) {
            float[][] p = new float[21][2];
            for (int i = 0; i < 21; i++) {
                p[i][0] = list.get(i).x() * w;
                p[i][1] = list.get(i).y() * h;
            }
            double score;
            if (previous == null) {
                double size = Math.hypot(p[0][0] - p[9][0], p[0][1] - p[9][1]) + 1;
                score = Math.hypot(p[4][0] - p[8][0], p[4][1] - p[8][1]) / size;
            } else {
                score = Math.hypot((p[4][0] + p[8][0]) / 2 - previous[0], (p[4][1] + p[8][1]) / 2 - previous[1]);
                if (score > w * 0.25) continue;
            }
            if (score < bestScore) {
                bestScore = score;
                best = p;
            }
        }
        return best;
    }
}
