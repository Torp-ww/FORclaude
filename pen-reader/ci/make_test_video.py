"""Видео для проверки: настоящая кисть из примера MediaPipe рисует известную траекторию на неподвижном фоне."""
import json, subprocess, sys, urllib.request
import cv2, numpy as np

out_dir = sys.argv[1]
urllib.request.urlretrieve(
    "https://storage.googleapis.com/mediapipe-tasks/hand_landmarker/woman_hands.jpg", "hands.jpg")
urllib.request.urlretrieve(
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    "hand.task")
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

img = cv2.imread("hands.jpg")
det = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
    base_options=python.BaseOptions(model_asset_path="hand.task"), num_hands=2))
res = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(img, cv2.COLOR_BGR2RGB)))
pts = np.array([[p.x * img.shape[1], p.y * img.shape[0]] for p in res.hand_landmarks[0]])
x0, y0 = pts.min(0) - 40
x1, y1 = pts.max(0) + 40
x0, y0 = max(int(x0), 0), max(int(y0), 0)
x1, y1 = min(int(x1), img.shape[1]), min(int(y1), img.shape[0])
crop = img[y0:y1, x0:x1]
hull = cv2.convexHull((pts - [x0, y0]).astype(np.int32))
mask = np.zeros(crop.shape[:2], np.uint8)
cv2.fillConvexPoly(mask, hull, 255)
mask = cv2.dilate(mask, np.ones((41, 41), np.uint8))
scale = 300.0 / max(crop.shape[:2])
crop = cv2.resize(crop, None, fx=scale, fy=scale)
mask = cv2.resize(mask, (crop.shape[1], crop.shape[0]))
alpha = (cv2.GaussianBlur(mask, (9, 9), 0) / 255.0)[..., None]

W, H, N = 720, 960, 120
rng = np.random.default_rng(1)
noise = rng.integers(150, 235, (H // 8, W // 8), np.uint8)
bg = cv2.cvtColor(cv2.resize(noise, (W, H), interpolation=cv2.INTER_CUBIC), cv2.COLOR_GRAY2BGR)

truth = []
ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
                       "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                       f"{out_dir}/hand.mp4"], stdin=subprocess.PIPE)
for i in range(N):
    u = i / (N - 1)
    dx = 60 + 240 * u
    dy = 320 + 70 * np.sin(u * 4 * np.pi)
    truth.append([float(dx), float(dy)])
    frame = bg.astype(np.float32)
    big = np.zeros_like(frame)
    a = np.zeros((H, W, 1), np.float32)
    big[:crop.shape[0], :crop.shape[1]] = crop
    a[:crop.shape[0], :crop.shape[1]] = alpha
    m = np.float32([[1, 0, dx], [0, 1, dy]])
    big = cv2.warpAffine(big, m, (W, H))
    a = cv2.warpAffine(a, m, (W, H))[..., None]
    frame = frame * (1 - a) + big * a
    ff.stdin.write(frame.astype(np.uint8).tobytes())
ff.stdin.close()
assert ff.wait() == 0
json.dump(truth, open(f"{out_dir}/truth.json", "w"))
