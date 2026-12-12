"""把客戶的像素角色 GIF 做成網站用的角色圖。

用法（在 mix-quiz-site 資料夾）：python tools/make_characters.py
來源：大專檔案/ip 像素化檔/ip像素第三版（12/12 第三版）
產出 assets/characters/：
  <人格>.gif  動畫（裁掉所有格都沒用到的空白，邊長超過 1000 就用最近鄰縮一半，保持像素清晰）
  <人格>.png  靜態圖（取畫面最完整的一格，最長邊縮到 640），給「減少動態」和存圖用
"""
import os

import numpy as np
from PIL import Image

SRC = r"D:\大專檔案-20261003T125815Z-1-001\大專檔案\ip 像素化檔\ip像素第三版-20261212T132951Z-1-001\ip像素第三版"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "characters")
FILES = {"G": "IMG_2268.GIF", "F": "IMG_2262.GIF", "R": "IMG_2265.GIF", "E": "IMG_2266.GIF", "H": "IMG_2267.GIF"}
MARGIN = 0.03     # 裁切後四周留一點空


def frames_of(path):
    im = Image.open(path)
    out = []
    for k in range(im.n_frames):
        im.seek(k)
        out.append((im.convert("RGBA"), im.info.get("duration", 100)))
    return out, im.info.get("loop", 0)


def main():
    for t, name in FILES.items():
        frames, loop = frames_of(os.path.join(SRC, name))
        alpha = np.stack([np.asarray(f)[..., 3] > 0 for f, _ in frames])
        ys, xs = np.where(alpha.any(axis=0))
        m = int(max(np.ptp(xs), np.ptp(ys)) * MARGIN)
        H, W = alpha.shape[1:]
        box = (max(0, xs.min() - m), max(0, ys.min() - m), min(W, xs.max() + 1 + m), min(H, ys.max() + 1 + m))
        crop = [(f.crop(box), d) for f, d in frames]
        w, h = crop[0][0].size
        if max(w, h) > 1000:
            crop = [(f.resize((w // 2, h // 2), Image.NEAREST), d) for f, d in crop]
        imgs = [f for f, _ in crop]
        imgs[0].save(os.path.join(OUT, t + ".gif"), save_all=True, append_images=imgs[1:],
                     duration=[d for _, d in crop], loop=loop, disposal=2, optimize=False)
        best = int(np.argmax(alpha.reshape(len(frames), -1).sum(axis=1)))   # 不透明像素最多＝最完整的一格
        still = imgs[best].copy()
        still.thumbnail((640, 640), Image.NEAREST)
        still.save(os.path.join(OUT, t + ".png"), optimize=True)
        print(t, name, "gif", imgs[0].size, len(imgs), "格", "still 第", best + 1, "格", still.size)


if __name__ == "__main__":
    main()
