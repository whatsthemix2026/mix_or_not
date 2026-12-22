# 無損壓縮 PNG（oxipng，像素完全不變）。重新產生場景圖或封面圖之後跑一次：python tools/optimize_png.py
import glob, os, oxipng
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
before = after = 0
for f in glob.glob(os.path.join(ROOT, "assets", "cover", "*.png")) + glob.glob(os.path.join(ROOT, "assets", "scenes", "*.png")) \
        + glob.glob(os.path.join(ROOT, "assets", "characters", "*.png")):
    before += os.path.getsize(f)
    oxipng.optimize(f, level=6, strip=oxipng.StripChunks.safe())
    after += os.path.getsize(f)
print(before // 1024, "KB →", after // 1024, "KB")
