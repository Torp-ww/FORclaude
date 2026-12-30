package ru.torp.penreader;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer;
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions;
import com.google.mlkit.vision.digitalink.recognition.Ink;
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext;
import com.google.mlkit.vision.digitalink.recognition.WritingArea;

import java.util.List;
import java.util.concurrent.TimeUnit;

import ru.torp.penreader.core.Trajectory;

/** Офлайн-распознавание штрихов (ML Kit). Вызывать из фонового потока. */
final class InkRecognizer {
    private InkRecognizer() {}

    static String recognize(List<Trajectory.Line> lines, String language) throws Exception {
        DigitalInkRecognitionModelIdentifier id = DigitalInkRecognitionModelIdentifier.fromLanguageTag(language);
        if (id == null) throw new IllegalStateException("Нет модели для языка " + language);
        DigitalInkRecognitionModel model = DigitalInkRecognitionModel.builder(id).build();
        RemoteModelManager manager = RemoteModelManager.getInstance();
        if (!Tasks.await(manager.isModelDownloaded(model))) {
            Tasks.await(manager.download(model, new DownloadConditions.Builder().build()), 3, TimeUnit.MINUTES);
        }
        DigitalInkRecognizer recognizer =
                DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build());
        try {
            StringBuilder text = new StringBuilder();
            for (Trajectory.Line line : lines) {
                Ink.Builder ink = Ink.builder();
                for (Trajectory.Stroke s : line.strokes) {
                    Ink.Stroke.Builder stroke = Ink.Stroke.builder();
                    for (Trajectory.Sample p : s.points) {
                        stroke.addPoint(Ink.Point.create(p.x - line.minX, p.y - line.minY, p.t));
                    }
                    ink.addStroke(stroke.build());
                }
                RecognitionContext context = RecognitionContext.builder()
                        .setPreContext("")
                        .setWritingArea(new WritingArea(Math.max(1, line.width()), Math.max(1, line.height() * 1.3f)))
                        .build();
                String part = Tasks.await(recognizer.recognize(ink.build(), context), 60, TimeUnit.SECONDS)
                        .getCandidates().stream().findFirst().map(c -> c.getText()).orElse("");
                if (part.isEmpty()) continue;
                if (text.length() > 0) text.append('\n');
                text.append(part);
            }
            return text.toString();
        } finally {
            recognizer.close();
        }
    }
}
