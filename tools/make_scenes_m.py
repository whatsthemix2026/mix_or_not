"""把客戶 12/12 的手機版設計稿（網頁jpg/手機板-XX.jpg，334×592）做成網站場景（768×1365）。

暫用版：客戶還沒給高解析圖，先放大這些 JPG 接上流程；拿到大圖後改 SRC/尺寸重跑即可。
用法（在 mix-quiz-site 資料夾）：python tools/make_scenes_m.py
產出：
  assets/scenes/<場景>.png   進度條清空、對話框裡的 ▼ 擦掉、白底去 JPG 雜點、減色成調色盤 PNG
  assets/scenes/bar_fill_m.png  手機版進度條「滿格」（青色格子，其他透明）
  assets/scenes/rise_steak.png  牛排盤（網頁上由下往上淡入）
  js/scenes_m.js            手機版版面的位置（佔 9:16 的百分比）與使用這個版面的場景
"""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

SRC = r"D:\大專檔案-20261003T125815Z-1-001\大專檔案\網頁\網頁jpg"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "scenes")

SCENES = {"curryshop": 9, "curry": 10, "curry2": 11, "smoke": 12, "hotpot": 13, "taro": 14,
          "dessert": 15, "steak": 18, "icecream": 19}
RISE = {"steak"}                      # 主體由下往上淡入（設計稿第 18 頁的備註）
W0, H0 = 334, 592
W, H = 768, 1365
SX, SY = W / W0, H / H0
COLORS = 64

# 以下座標都是設計稿 334×592 的像素
TRACK = (42, 18, 282, 39)             # 進度條裡面（清空範圍）
EMPTY_COL = (9, 200)                  # 用第 9 頁進度條沒填的那一欄當「空格」
TRI = (276, 553, 308, 571)            # 對話框右下的 ▼
BOX_IN = (21, 340, 308, 571)          # 對話框白底
GEO = {                               # 給網頁用的位置
    "back": (2, 10, 34, 46),
    "music": (300, 8, 334, 48),
    "text": (33, 349, 296, 566),
}


def pct(box, sx=1 / W0, sy=1 / H0):
    x0, y0, x1, y1 = box
    return {"x": round(x0 * sx * 100, 3), "y": round(y0 * sy * 100, 3),
            "w": round((x1 - x0) * sx * 100, 3), "h": round((y1 - y0) * sy * 100, 3)}


def load(n):
    return np.asarray(Image.open(os.path.join(SRC, "手機板-%02d.jpg" % n)).convert("RGB")).copy()


def clean(a, empty):
    x0, y0, x1, y1 = TRACK
    a[y0:y1, x0:x1] = empty[:, None, :]
    tx0, ty0, tx1, ty1 = TRI
    white = np.array([255, 255, 255])
    grey = np.median(a[573:576, 120:200].reshape(-1, 3), axis=0)
    a[ty0:ty1, tx0:tx1] = white
    a[ty1 - 1:ty1 + 1, tx0:tx1] = grey          # 被 ▼ 蓋住的那一點下緣陰影
    return a


def finish(a):
    im = Image.fromarray(a).resize((W, H), Image.LANCZOS)
    b = np.asarray(im).copy()
    x0, y0, x1, y1 = [round(v) for v in (BOX_IN[0] * SX, BOX_IN[1] * SY, BOX_IN[2] * SX, BOX_IN[3] * SY)]
    reg = b[y0:y1, x0:x1]
    reg[reg.min(axis=2) > 200] = 255           # 對話框白底的 JPG 雜點
    return Image.fromarray(b)


def quant(im):
    return im.quantize(COLORS, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


def main():
    empty = load(9)[TRACK[1]:TRACK[3], EMPTY_COL[1]].copy()
    geo = {k: pct(v) for k, v in GEO.items()}
    geo["rise"] = {}

    # 進度條滿格：第 20 頁有 13 格，照間距補到 14 格把整條填滿
    a20 = load(20)
    big = np.asarray(Image.fromarray(a20).resize((W, H), Image.LANCZOS)).astype(int)
    hy0, hy1 = round(TRACK[1] * SY), round(TRACK[3] * SY)
    hdr = big[hy0:hy1, :, :]
    cyan = (hdr[..., 1] > 170) & (hdr[..., 2] > 170) & (hdr[..., 0] < 140)
    cols = np.where(cyan.any(axis=0))[0]
    starts = [c for c in cols if c - 1 not in cols]
    pitch = (starts[-1] - starts[0]) / (len(starts) - 1)
    rgba = np.zeros((hy1 - hy0, W, 4), np.uint8)
    rgba[cyan, :3] = hdr[cyan]
    rgba[cyan, 3] = 255
    last = rgba[:, starts[-1]:starts[-1] + int(pitch)].copy()
    s14 = int(round(starts[-1] + pitch))
    rgba[:, s14:s14 + last.shape[1]] = np.maximum(rgba[:, s14:s14 + last.shape[1]], last)
    ys, xs = np.where(rgba[..., 3] > 0)
    fx0, fx1, fy0, fy1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    Image.fromarray(rgba[fy0:fy1, fx0:fx1], "RGBA").save(os.path.join(OUT, "bar_fill_m.png"), optimize=True)
    geo["bar"] = pct((fx0, fy0 + hy0, fx1, fy1 + hy0), 1 / W, 1 / H)

    for name, n in SCENES.items():
        im = quant(finish(clean(load(n), empty)))
        if name in RISE:
            b = np.asarray(im).copy()
            bg = b[round(200 * SY), 8].copy()          # 左邊空白處的底色
            top, bottom = round(60 * SY), round(326 * SY)
            diff = np.abs(b[top:bottom].astype(int) - bg).sum(axis=2) > 24
            lab, n_lab = ndimage.label(diff)               # 只留最大一塊（盤子），上方的點點底紋不動
            big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
            mask = ndimage.binary_fill_holes(ndimage.binary_dilation(lab == big, iterations=4))
            full = np.zeros(b.shape[:2], bool)
            full[top:bottom] = mask
            ys, xs = np.where(full)
            rx0, rx1, ry0, ry1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            layer = np.zeros((ry1 - ry0, rx1 - rx0, 4), np.uint8)
            layer[..., :3] = b[ry0:ry1, rx0:rx1]
            layer[..., 3] = np.where(full[ry0:ry1, rx0:rx1], 255, 0)
            Image.fromarray(layer, "RGBA").save(os.path.join(OUT, "rise_%s.png" % name), optimize=True)
            b[full] = bg
            im = Image.fromarray(b)
            geo["rise"][name] = dict(pct((rx0, ry0, rx1, ry1), 1 / W, 1 / H), src="rise_%s.png" % name)
        im.save(os.path.join(OUT, name + ".png"), optimize=True)
        print(name, os.path.getsize(os.path.join(OUT, name + ".png")) // 1024, "KB")

    geo["scenes"] = sorted(SCENES)
    with open(os.path.join(ROOT, "js", "scenes_m.js"), "w", encoding="utf-8") as f:
        f.write("// 由 tools/make_scenes_m.py 自動產生，請勿手改。手機版設計稿（12/12）的版面位置，佔 9:16 場景的百分比。\n")
        f.write("window.SCENE_GEO_M = " + json.dumps(geo, ensure_ascii=False, indent=1) + ";\n")


if __name__ == "__main__":
    main()
