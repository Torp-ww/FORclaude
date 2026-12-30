package ru.torp.penreader;

import org.opencv.core.Core;
import org.opencv.core.Mat;
import org.opencv.core.MatOfByte;
import org.opencv.core.MatOfFloat;
import org.opencv.core.MatOfPoint;
import org.opencv.core.MatOfPoint2f;
import org.opencv.core.Point;
import org.opencv.core.Scalar;
import org.opencv.core.Size;
import org.opencv.core.TermCriteria;
import org.opencv.imgproc.Imgproc;
import org.opencv.video.Video;

import java.util.Arrays;

import ru.torp.penreader.core.Trajectory;

/**
 * Следит за точкой письма: оптический поток у пальцев минус движение фона (камеры),
 * с мягкой привязкой к ключевым точкам руки, чтобы не накапливался дрейф.
 */
final class PenTracker {
    private final Point manualStart;
    private Mat prev;
    private Point focus;
    private float handSize;
    private double camX, camY, estX, estY;
    private boolean started;

    /** manualStart: точка, которую указал пользователь (в пикселях кадра), или null. */
    PenTracker(Point manualStart) {
        this.manualStart = manualStart;
    }

    /** hand: 21 точка {x,y} в пикселях кадра или null. */
    Trajectory.Sample process(Mat gray, float[][] hand, long t) {
        if (handSize == 0) handSize = gray.cols() * 0.18f;
        Point pinch = null;
        if (hand != null) {
            pinch = new Point((hand[4][0] + hand[8][0]) / 2, (hand[4][1] + hand[8][1]) / 2);
            float size = (float) Math.hypot(hand[0][0] - hand[9][0], hand[0][1] - hand[9][1]);
            if (size > 10) handSize = handSize * 0.8f + size * 0.2f;
        }
        // при ручной метке ключевые точки не трогают положение пера
        boolean useHand = manualStart == null;

        double[] move = null;
        double[] cam = {0, 0};
        if (prev != null && focus != null) {
            double[] bg = flow(prev, gray, backgroundMask(prev, focus, handSize), 120, 8);
            if (bg != null) cam = bg;
            double[] local = flow(prev, gray, tipMask(prev, focus, handSize), 60, 4);
            if (local != null) move = local;
        }
        if (prev != null) prev.release();
        prev = gray.clone();
        camX += cam[0];
        camY += cam[1];

        if (!started) {
            Point first = manualStart != null ? manualStart : pinch;
            if (first == null) return new Trajectory.Sample(0, 0, t, false);
            started = true;
            focus = first;
            estX = first.x - camX;
            estY = first.y - camY;
            return new Trajectory.Sample((float) estX, (float) estY, t, true);
        }

        boolean valid = false;
        if (move != null) {
            estX += move[0] - cam[0];
            estY += move[1] - cam[1];
            focus = new Point(focus.x + move[0], focus.y + move[1]);
            valid = true;
        }
        if (useHand && pinch != null) {
            double wx = pinch.x - camX, wy = pinch.y - camY;
            double keep = valid ? 0.9 : 0.0;
            estX = estX * keep + wx * (1 - keep);
            estY = estY * keep + wy * (1 - keep);
            focus = new Point(focus.x * 0.6 + pinch.x * 0.4, focus.y * 0.6 + pinch.y * 0.4);
            valid = true;
        }
        focus.x = Math.max(0, Math.min(gray.cols() - 1, focus.x));
        focus.y = Math.max(0, Math.min(gray.rows() - 1, focus.y));
        return new Trajectory.Sample((float) estX, (float) estY, t, valid);
    }

    void release() {
        if (prev != null) prev.release();
        prev = null;
    }

    private static Mat tipMask(Mat like, Point focus, float handSize) {
        Mat mask = Mat.zeros(like.size(), org.opencv.core.CvType.CV_8UC1);
        Imgproc.circle(mask, focus, Math.max(12, (int) (handSize * 0.45f)), new Scalar(255), -1);
        return mask;
    }

    private static Mat backgroundMask(Mat like, Point focus, float handSize) {
        Mat mask = new Mat(like.size(), org.opencv.core.CvType.CV_8UC1, new Scalar(255));
        Imgproc.circle(mask, focus, (int) (handSize * 2.2f), new Scalar(0), -1);
        return mask;
    }

    /** Медианный сдвиг особых точек внутри маски; null, если точек мало. Освобождает mask. */
    private static double[] flow(Mat from, Mat to, Mat mask, int maxPoints, int minPoints) {
        MatOfPoint corners = new MatOfPoint();
        Imgproc.goodFeaturesToTrack(from, corners, maxPoints, 0.01, 4, mask);
        mask.release();
        if (corners.empty()) return null;
        MatOfPoint2f p0 = new MatOfPoint2f(corners.toArray());
        MatOfPoint2f p1 = new MatOfPoint2f();
        MatOfPoint2f back = new MatOfPoint2f();
        MatOfByte ok = new MatOfByte(), okBack = new MatOfByte();
        MatOfFloat err = new MatOfFloat();
        TermCriteria crit = new TermCriteria(TermCriteria.COUNT + TermCriteria.EPS, 30, 0.01);
        Video.calcOpticalFlowPyrLK(from, to, p0, p1, ok, err, new Size(21, 21), 3, crit);
        Video.calcOpticalFlowPyrLK(to, from, p1, back, okBack, err, new Size(21, 21), 3, crit);
        Point[] a = p0.toArray(), b = p1.toArray(), c = back.toArray();
        byte[] s1 = ok.toArray(), s2 = okBack.toArray();
        double[][] d = new double[a.length][];
        int n = 0;
        for (int i = 0; i < a.length; i++) {
            if (s1[i] == 0 || s2[i] == 0) continue;
            if (Math.hypot(a[i].x - c[i].x, a[i].y - c[i].y) > 1.0) continue;
            d[n++] = new double[]{b[i].x - a[i].x, b[i].y - a[i].y};
        }
        corners.release(); p0.release(); p1.release(); back.release();
        ok.release(); okBack.release(); err.release();
        if (n < minPoints) return null;
        double[][] used = Arrays.copyOf(d, n);
        // у кончика ручки часть точек лежит на неподвижной бумаге — берём движущуюся часть
        if (maxPoints <= 60) {
            Arrays.sort(used, (u, v) -> Double.compare(Math.hypot(v[0], v[1]), Math.hypot(u[0], u[1])));
            used = Arrays.copyOf(used, Math.max(minPoints, (int) (n * 0.6)));
        }
        double[] xs = new double[used.length], ys = new double[used.length];
        for (int i = 0; i < used.length; i++) {
            xs[i] = used[i][0];
            ys[i] = used[i][1];
        }
        Arrays.sort(xs);
        Arrays.sort(ys);
        return new double[]{xs[xs.length / 2], ys[ys.length / 2]};
    }
}
