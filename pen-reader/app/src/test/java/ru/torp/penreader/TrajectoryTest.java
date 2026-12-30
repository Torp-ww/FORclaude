package ru.torp.penreader;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

import ru.torp.penreader.core.Trajectory;

public class TrajectoryTest {
    private long t;
    private final List<Trajectory.Sample> samples = new ArrayList<>();

    private void move(float x0, float y0, float x1, float y1) {
        for (int i = 0; i <= 12; i++, t += 33) {
            samples.add(new Trajectory.Sample(x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12, t, true));
        }
    }

    private void rest(float x, float y, int frames) {
        for (int i = 0; i < frames; i++, t += 33) samples.add(new Trajectory.Sample(x, y, t, true));
    }

    @Test
    public void pauseSplitsStrokes() {
        move(0, 40, 0, 0);
        rest(0, 0, 20);
        move(0, 0, 30, 40);
        List<Trajectory.Line> lines = Trajectory.build(samples);
        assertEquals(1, lines.size());
        assertEquals(2, lines.get(0).strokes.size());
    }

    @Test
    public void continuousMotionStaysOneStroke() {
        move(0, 40, 10, 0);
        move(10, 0, 20, 40);
        move(20, 40, 30, 0);
        List<Trajectory.Line> lines = Trajectory.build(samples);
        assertEquals(1, lines.size());
        assertEquals(1, lines.get(0).strokes.size());
        assertEquals(30, lines.get(0).width(), 1.5);
        assertEquals(40, lines.get(0).height(), 3);
    }

    @Test
    public void returnToLineStartMakesNewLine() {
        for (int i = 0; i < 5; i++) {
            move(i * 40, 30, i * 40 + 20, 0);
            rest(i * 40 + 20, 0, 15);
        }
        for (int i = 0; i < 3; i++) {
            move(i * 40, 120, i * 40 + 20, 90);
            rest(i * 40 + 20, 90, 15);
        }
        assertEquals(2, Trajectory.build(samples).size());
    }

    @Test
    public void lostTrackingBreaksStroke() {
        move(0, 0, 20, 20);
        t += 600;
        move(40, 0, 60, 20);
        assertEquals(2, Trajectory.build(samples).get(0).strokes.size());
    }

    @Test
    public void emptyAndStillInputGiveNothing() {
        assertTrue(Trajectory.build(samples).isEmpty());
        rest(5, 5, 100);
        assertTrue(Trajectory.build(samples).isEmpty());
    }

    @Test
    public void quarterTurnsRotateClockwise() {
        samples.add(new Trajectory.Sample(1, 0, 0, true));
        Trajectory.Sample r = Trajectory.transform(samples, 1, false, 1).get(0);
        assertEquals(0, r.x, 1e-4);
        assertEquals(1, r.y, 1e-4);
        r = Trajectory.transform(samples, 4, true, 2).get(0);
        assertEquals(-1, r.x, 1e-4);
    }
}
