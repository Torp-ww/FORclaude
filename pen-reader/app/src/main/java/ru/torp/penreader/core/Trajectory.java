package ru.torp.penreader.core;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Превращает дорожку точки письма (по кадрам) в штрихи и строки.
 * Чистая Java без зависимостей от Android, чтобы проверяться обычными тестами.
 */
public final class Trajectory {
    private Trajectory() {}

    /** Положение кончика ручки в кадре t (мс). valid=false, если точку не нашли. */
    public static final class Sample {
        public final float x, y;
        public final long t;
        public final boolean valid;
        public Sample(float x, float y, long t, boolean valid) {
            this.x = x; this.y = y; this.t = t; this.valid = valid;
        }
    }

    public static final class Stroke {
        public final List<Sample> points = new ArrayList<>();
    }

    public static final class Line {
        public final List<Stroke> strokes = new ArrayList<>();
        public float minX, minY, maxX, maxY;
        public float width() { return maxX - minX; }
        public float height() { return maxY - minY; }
    }

    /** Поворот на quarterTurns*90 по часовой, зеркало и растяжение по высоте. */
    public static List<Sample> transform(List<Sample> in, int quarterTurns, boolean mirror, float stretchY) {
        List<Sample> out = new ArrayList<>(in.size());
        for (Sample s : in) {
            float x = s.x, y = s.y;
            for (int i = 0; i < (quarterTurns & 3); i++) {
                float nx = -y;
                y = x;
                x = nx;
            }
            if (mirror) x = -x;
            out.add(new Sample(x, y * stretchY, s.t, s.valid));
        }
        return out;
    }

    /** Скользящее среднее по соседним найденным точкам: убирает дрожание трекера. */
    static List<Sample> smooth(List<Sample> in, int radius) {
        List<Sample> out = new ArrayList<>(in.size());
        for (int i = 0; i < in.size(); i++) {
            Sample s = in.get(i);
            if (!s.valid) { out.add(s); continue; }
            float sx = s.x, sy = s.y;
            int n = 1;
            for (int k = 1; k <= radius; k++) {
                // только симметричные пары, чтобы не укорачивать концы штрихов
                if (i - k < 0 || i + k >= in.size()) break;
                Sample a = in.get(i - k), b = in.get(i + k);
                if (!a.valid || !b.valid) break;
                sx += a.x + b.x;
                sy += a.y + b.y;
                n += 2;
            }
            out.add(new Sample(sx / n, sy / n, s.t, true));
        }
        return out;
    }

    public static List<Line> build(List<Sample> raw) {
        List<Sample> samples = smooth(raw, 1);
        List<Stroke> strokes = split(samples);
        return toLines(strokes);
    }

    /** Штрих обрывается на паузе (ручку могли поднять) или когда точка надолго потеряна. */
    static List<Stroke> split(List<Sample> samples) {
        List<Float> speeds = new ArrayList<>();
        Sample prev = null;
        for (Sample s : samples) {
            if (!s.valid) continue;
            if (prev != null && s.t > prev.t) speeds.add(dist(prev, s) / (s.t - prev.t));
            prev = s;
        }
        List<Stroke> out = new ArrayList<>();
        if (speeds.isEmpty()) return out;
        float[] sorted = new float[speeds.size()];
        for (int i = 0; i < sorted.length; i++) sorted[i] = speeds.get(i);
        Arrays.sort(sorted);
        float fast = Math.max(sorted[(int) (sorted.length * 0.8f)], 1e-4f);
        float idleSpeed = fast * 0.12f;

        Stroke current = new Stroke();
        Sample last = null;
        long idleSince = -1;
        for (Sample s : samples) {
            if (!s.valid) continue;
            if (last != null) {
                long dt = Math.max(1, s.t - last.t);
                if (dt > 250) {
                    add(out, current);
                    current = new Stroke();
                    idleSince = -1;
                } else if (dist(last, s) / dt > fast * 4) {
                    // резкий скачок — это перенос ручки по воздуху, а не письмо
                    add(out, current);
                    current = new Stroke();
                    current.points.add(s);
                    last = s;
                    idleSince = -1;
                    continue;
                } else if (dist(last, s) / dt < idleSpeed) {
                    if (idleSince < 0) idleSince = last.t;
                    last = new Sample(last.x, last.y, s.t, true);
                    if (s.t - idleSince >= 350 && !current.points.isEmpty()) {
                        add(out, current);
                        current = new Stroke();
                    }
                    continue;
                } else {
                    idleSince = -1;
                }
            }
            if (current.points.isEmpty() && last != null && s.t - last.t <= 250) current.points.add(last);
            current.points.add(s);
            last = s;
        }
        add(out, current);
        return out;
    }

    private static void add(List<Stroke> out, Stroke s) {
        if (s.points.size() < 3) return;
        float[] b = bounds(s.points);
        if (b[2] - b[0] < 1.5f && b[3] - b[1] < 1.5f) return;
        out.add(s);
    }

    /** Новая строка: перо резко ушло далеко влево и при этом вниз. */
    static List<Line> toLines(List<Stroke> strokes) {
        List<Line> lines = new ArrayList<>();
        if (strokes.isEmpty()) return lines;
        List<Float> heights = new ArrayList<>();
        for (Stroke s : strokes) {
            float[] b = bounds(s.points);
            heights.add(b[3] - b[1]);
        }
        float[] h = new float[heights.size()];
        for (int i = 0; i < h.length; i++) h[i] = heights.get(i);
        Arrays.sort(h);
        float textHeight = Math.max(h[h.length / 2], 4f);

        Line line = new Line();
        for (Stroke s : strokes) {
            if (!line.strokes.isEmpty()) {
                float[] b = bounds(s.points);
                float cy = (b[1] + b[3]) / 2;
                float lineCy = (line.minY + line.maxY) / 2;
                boolean wentBack = b[0] < line.minX + line.width() * 0.3f && line.width() > textHeight * 2;
                if (wentBack && cy - lineCy > textHeight * 0.9f) {
                    lines.add(line);
                    line = new Line();
                }
            }
            append(line, s);
        }
        lines.add(line);
        return lines;
    }

    private static void append(Line line, Stroke s) {
        float[] b = bounds(s.points);
        if (line.strokes.isEmpty()) {
            line.minX = b[0]; line.minY = b[1]; line.maxX = b[2]; line.maxY = b[3];
        } else {
            line.minX = Math.min(line.minX, b[0]);
            line.minY = Math.min(line.minY, b[1]);
            line.maxX = Math.max(line.maxX, b[2]);
            line.maxY = Math.max(line.maxY, b[3]);
        }
        line.strokes.add(s);
    }

    static float[] bounds(List<Sample> p) {
        float[] b = {Float.MAX_VALUE, Float.MAX_VALUE, -Float.MAX_VALUE, -Float.MAX_VALUE};
        for (Sample s : p) {
            b[0] = Math.min(b[0], s.x);
            b[1] = Math.min(b[1], s.y);
            b[2] = Math.max(b[2], s.x);
            b[3] = Math.max(b[3], s.y);
        }
        return b;
    }

    private static float dist(Sample a, Sample b) {
        return (float) Math.hypot(a.x - b.x, a.y - b.y);
    }
}
