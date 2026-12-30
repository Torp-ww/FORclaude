package ru.torp.penreader;

import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Отправляет само видео (и нарисованную траекторию) в нейросеть. Вызывать из фонового потока. */
final class AiClient {
    static final String OPENAI_BASE = "https://api.openai.com/v1";
    private static final String GEMINI = "https://generativelanguage.googleapis.com";
    private static final String[] GEMINI_MODELS = {"gemini-3.8-flash", "gemini-3.5-flash-lite"};

    interface Status { void show(String message); }

    private AiClient() {}

    static String prompt(String language) {
        return "На видео человек пишет ручкой. Восстанови, что именно он пишет, по траектории движения ручки, "
                + "пальцев и руки, а также по звуку пера. Бумага и сам текст могут быть не видны. "
                + "Просмотри моменты письма покадрово с высокой частотой, учти движение камеры и угол съёмки, "
                + "отдели движения по воздуху от письма. Вероятный язык: "
                + (language.startsWith("ru") ? "русский" : "английский")
                + ". Приложенная картинка — черновая траектория, построенная трекером на телефоне: она может "
                + "быть искажена или повёрнута, доверяй видео больше. Ответь по-русски в формате:\n"
                + "Текст: <что написано>\nУверенность: <низкая/средняя/высокая>\nДругие варианты: <если есть>\n"
                + "Если прочитать нельзя, так и скажи и не выдумывай.";
    }

    static String openAi(String base, String key, File video, byte[] trajectoryPng, String language,
                         Status status) throws IOException, JSONException {
        status.show("Загружаю видео в OpenAI…");
        String fileId = uploadOpenAi(base, key, video);
        try {
            JSONArray content = new JSONArray()
                    .put(new JSONObject().put("type", "input_video_reference").put("execution", "server")
                            .put("file_id", fileId))
                    .put(new JSONObject().put("type", "input_image").put("image_url",
                            "data:image/png;base64," + Base64.encodeToString(trajectoryPng, Base64.NO_WRAP)))
                    .put(new JSONObject().put("type", "input_text").put("text", prompt(language)));
            JSONObject body = new JSONObject()
                    .put("model", "gpt-6.3-astra")
                    .put("reasoning", new JSONObject().put("effort", "high"))
                    .put("tools", new JSONArray()
                            .put(new JSONObject().put("type", "video_read").put("execution", "server")))
                    .put("input", new JSONArray().put(new JSONObject().put("role", "user").put("content", content)));
            status.show("GPT-6.3 Astra смотрит видео. Это может занять до 10 минут…");
            JSONObject response;
            try {
                // фоновый режим не держит соединение открытым все эти минуты
                response = json(request("POST", base + "/responses", key,
                        new JSONObject(body.toString()).put("background", true).put("store", false), 120));
            } catch (HttpError e) {
                if (e.code != 400 || !e.getMessage().contains("background")) throw e;
                response = json(request("POST", base + "/responses", key, body, 900));
            }
            long deadline = System.currentTimeMillis() + 20 * 60_000;
            while (response.optString("status").equals("queued")
                    || response.optString("status").equals("in_progress")) {
                if (System.currentTimeMillis() > deadline) throw new IOException("Нейросеть не ответила за 20 минут");
                sleep(5000);
                response = json(request("GET", base + "/responses/" + response.getString("id"), key, null, 60));
            }
            return openAiText(response);
        } finally {
            try {
                request("DELETE", base + "/files/" + fileId, key, null, 30);
            } catch (IOException ignored) {
                // файл удалится позже вручную; на результат не влияет
            }
        }
    }

    static String openAiText(JSONObject response) throws JSONException, IOException {
        StringBuilder text = new StringBuilder();
        JSONArray output = response.optJSONArray("output");
        for (int i = 0; output != null && i < output.length(); i++) {
            JSONArray content = output.getJSONObject(i).optJSONArray("content");
            for (int j = 0; content != null && j < content.length(); j++) {
                JSONObject part = content.getJSONObject(j);
                if (part.optString("type").equals("output_text")) text.append(part.optString("text"));
            }
        }
        if (text.length() == 0) {
            throw new IOException("Пустой ответ нейросети (статус " + response.optString("status") + ")");
        }
        return text.toString().trim();
    }

    private static String uploadOpenAi(String base, String key, File video) throws IOException, JSONException {
        String boundary = "----pen" + System.nanoTime();
        byte[] head = ("--" + boundary + "\r\nContent-Disposition: form-data; name=\"purpose\"\r\n\r\nuser_data\r\n"
                + "--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"pen.mp4\"\r\n"
                + "Content-Type: video/mp4\r\n\r\n").getBytes(StandardCharsets.UTF_8);
        byte[] tail = ("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8);
        HttpURLConnection c = open("POST", base + "/files", 300);
        c.setRequestProperty("Authorization", "Bearer " + key);
        c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(head.length + video.length() + tail.length);
        try (OutputStream out = c.getOutputStream(); InputStream in = new FileInputStream(video)) {
            out.write(head);
            copy(in, out);
            out.write(tail);
        }
        return json(read(c)).getString("id");
    }

    static String gemini(String key, File video, byte[] trajectoryPng, String language, Status status)
            throws IOException, JSONException {
        status.show("Загружаю видео в Gemini…");
        HttpURLConnection start = open("POST", GEMINI + "/upload/v1beta/files", 60);
        start.setRequestProperty("x-goog-api-key", key);
        start.setRequestProperty("X-Goog-Upload-Protocol", "resumable");
        start.setRequestProperty("X-Goog-Upload-Command", "start");
        start.setRequestProperty("X-Goog-Upload-Header-Content-Length", String.valueOf(video.length()));
        start.setRequestProperty("X-Goog-Upload-Header-Content-Type", "video/mp4");
        start.setRequestProperty("Content-Type", "application/json");
        start.setDoOutput(true);
        try (OutputStream out = start.getOutputStream()) {
            out.write("{\"file\":{\"display_name\":\"pen\"}}".getBytes(StandardCharsets.UTF_8));
        }
        String uploadUrl = start.getHeaderField("X-Goog-Upload-URL");
        read(start);
        if (uploadUrl == null) throw new IOException("Gemini не принял загрузку");
        HttpURLConnection up = open("POST", uploadUrl, 300);
        up.setRequestProperty("X-Goog-Upload-Command", "upload, finalize");
        up.setRequestProperty("X-Goog-Upload-Offset", "0");
        up.setDoOutput(true);
        up.setFixedLengthStreamingMode(video.length());
        try (OutputStream out = up.getOutputStream(); InputStream in = new FileInputStream(video)) {
            copy(in, out);
        }
        JSONObject file = json(read(up)).getJSONObject("file");
        String name = file.getString("name");
        for (int i = 0; file.optString("state").equals("PROCESSING") && i < 90; i++) {
            sleep(2000);
            file = json(geminiRequest("GET", GEMINI + "/v1beta/" + name, key, null));
        }
        status.show("Gemini смотрит видео…");
        JSONArray parts = new JSONArray()
                .put(new JSONObject()
                        .put("file_data", new JSONObject().put("mime_type", "video/mp4")
                                .put("file_uri", file.getString("uri")))
                        .put("video_metadata", new JSONObject().put("fps", 12)))
                .put(new JSONObject().put("inline_data", new JSONObject().put("mime_type", "image/png")
                        .put("data", Base64.encodeToString(trajectoryPng, Base64.NO_WRAP))))
                .put(new JSONObject().put("text", prompt(language)));
        JSONObject body = new JSONObject().put("contents",
                new JSONArray().put(new JSONObject().put("parts", parts)));
        IOException last = null;
        for (String model : GEMINI_MODELS) {
            try {
                JSONObject response = json(geminiRequest("POST",
                        GEMINI + "/v1beta/models/" + model + ":generateContent", key, body));
                JSONArray out = response.getJSONArray("candidates").getJSONObject(0)
                        .getJSONObject("content").getJSONArray("parts");
                StringBuilder text = new StringBuilder();
                for (int i = 0; i < out.length(); i++) text.append(out.getJSONObject(i).optString("text"));
                return text.toString().trim();
            } catch (HttpError e) {
                if (e.code != 404 && e.code != 429 && e.code != 503) throw e;
                last = e;
            }
        }
        throw last;
    }

    private static String geminiRequest(String method, String url, String key, JSONObject body) throws IOException {
        HttpURLConnection c = open(method, url, 300);
        c.setRequestProperty("x-goog-api-key", key);
        if (body != null) send(c, body);
        return read(c);
    }

    private static String request(String method, String url, String key, JSONObject body, int timeoutSeconds)
            throws IOException {
        HttpURLConnection c = open(method, url, timeoutSeconds);
        c.setRequestProperty("Authorization", "Bearer " + key);
        if (body != null) send(c, body);
        return read(c);
    }

    private static void send(HttpURLConnection c, JSONObject body) throws IOException {
        c.setRequestProperty("Content-Type", "application/json");
        c.setDoOutput(true);
        try (OutputStream out = c.getOutputStream()) {
            out.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
    }

    private static HttpURLConnection open(String method, String url, int timeoutSeconds) throws IOException {
        if (!url.startsWith("https://")) throw new IOException("Адрес API должен начинаться с https://");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(30_000);
        c.setReadTimeout(timeoutSeconds * 1000);
        return c;
    }

    static final class HttpError extends IOException {
        final int code;
        HttpError(int code, String message) {
            super(message);
            this.code = code;
        }
    }

    private static String read(HttpURLConnection c) throws IOException {
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) {
            try (InputStream closing = in) {
                copy(closing, out);
            }
        }
        String text = out.toString("UTF-8");
        if (code >= 400) {
            String message = text;
            try {
                message = new JSONObject(text).getJSONObject("error").getString("message");
            } catch (JSONException ignored) {
                // не JSON — показываем как есть
            }
            if (message.length() > 400) message = message.substring(0, 400);
            throw new HttpError(code, "Ошибка " + code + ": " + message);
        }
        return text;
    }

    private static JSONObject json(String text) throws JSONException {
        return new JSONObject(text);
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
    }

    private static void sleep(long ms) throws IOException {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Отменено");
        }
    }
}
