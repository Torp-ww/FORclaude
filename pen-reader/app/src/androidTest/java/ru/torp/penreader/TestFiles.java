package ru.torp.penreader;

import androidx.test.platform.app.InstrumentationRegistry;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Файлы, которые Gradle забирает с эмулятора после тестов. */
final class TestFiles {
    static void write(String name, byte[] data) throws IOException {
        String dir = InstrumentationRegistry.getArguments().getString("additionalTestOutputDir");
        if (dir == null) return;
        try (OutputStream out = new FileOutputStream(new File(dir, name))) {
            out.write(data);
        }
    }
}
