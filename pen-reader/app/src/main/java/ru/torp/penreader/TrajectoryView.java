package ru.torp.penreader;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.view.View;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;

import ru.torp.penreader.core.Trajectory;

/** Рисует восстановленную траекторию пера. */
public class TrajectoryView extends View {
    private List<Trajectory.Line> lines = new ArrayList<>();

    public TrajectoryView(Context context) {
        super(context);
    }

    void show(List<Trajectory.Line> value) {
        lines = value;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        draw(canvas, lines, getWidth(), getHeight());
    }

    static byte[] png(List<Trajectory.Line> lines) {
        Bitmap bitmap = Bitmap.createBitmap(1280, 640, Bitmap.Config.ARGB_8888);
        draw(new Canvas(bitmap), lines, bitmap.getWidth(), bitmap.getHeight());
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
        bitmap.recycle();
        return out.toByteArray();
    }

    private static void draw(Canvas canvas, List<Trajectory.Line> lines, int w, int h) {
        canvas.drawColor(Color.WHITE);
        if (lines.isEmpty()) return;
        float minX = Float.MAX_VALUE, minY = Float.MAX_VALUE, maxX = -Float.MAX_VALUE, maxY = -Float.MAX_VALUE;
        for (Trajectory.Line l : lines) {
            minX = Math.min(minX, l.minX);
            minY = Math.min(minY, l.minY);
            maxX = Math.max(maxX, l.maxX);
            maxY = Math.max(maxY, l.maxY);
        }
        float pad = Math.min(w, h) * 0.08f;
        float scale = Math.min((w - 2 * pad) / Math.max(1, maxX - minX), (h - 2 * pad) / Math.max(1, maxY - minY));
        float dx = (w - (maxX - minX) * scale) / 2 - minX * scale;
        float dy = (h - (maxY - minY) * scale) / 2 - minY * scale;
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStrokeWidth(Math.max(3f, Math.min(w, h) * 0.012f));
        paint.setStrokeCap(Paint.Cap.ROUND);
        for (Trajectory.Line l : lines) {
            for (Trajectory.Stroke s : l.strokes) {
                for (int i = 1; i < s.points.size(); i++) {
                    Trajectory.Sample a = s.points.get(i - 1), b = s.points.get(i);
                    paint.setColor(Color.rgb(20, 33, 61));
                    canvas.drawLine(a.x * scale + dx, a.y * scale + dy, b.x * scale + dx, b.y * scale + dy, paint);
                }
                paint.setColor(Color.rgb(252, 163, 17));
                Trajectory.Sample first = s.points.get(0);
                canvas.drawCircle(first.x * scale + dx, first.y * scale + dy, paint.getStrokeWidth() * 0.8f, paint);
            }
        }
    }
}
