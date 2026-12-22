"""把客戶 12/17 的高解析手機版設計稿（網頁jpg/手機板-XX.jpg，4500×8001）做成網站場景（1080×1920）。

取代 tools/make_scenes_m.py（12/12 的 334×592 暫用小圖）。第 2～20 頁全部改用這一版。
用法（在 mix-quiz-site 資料夾）：python tools/make_scenes_hd.py
產出：
  assets/scenes/<場景>.png        進度條清空、對話框的 ▼ 擦掉、減色成調色盤 PNG
  assets/scenes/bar_fill_m.png    進度條「滿格」（青色格子，其他透明）
  assets/scenes/rise_steak.png    牛排盤（網頁上由下往上淡入）
  assets/scenes/fx_eggroll_*.png  蛋餅頁的兩瓶醬（從圖上切下來，原位補回盤子）＋淋上去的醬
  assets/scenes/egg.png           孵蛋頁的蛋（從第 20 頁蛋小舖上切下來）
  assets/scenes/trans_day.png / trans_night.png   第 6、16 頁轉場背景（字擦掉，網頁自己疊字）
  js/scenes_m.js                  版面位置（佔 9:16 的百分比）、使用這個版面的場景、特效位置
"""
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage

SRC = r"D:\大專檔案-20261003T125815Z-1-001\大專檔案\網頁\網頁jpg-20261217T122154Z-1-001\網頁jpg"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "scenes")

SCENES = {"desert": 2, "market": 3, "eggroll": 4, "exotic": 5, "hometown": 7, "closed": 8,
          "curryshop": 9, "curry": 10, "curry2": 11, "smoke": 12, "hotpot": 13, "taro": 14,
          "dessert": 15, "nightmarket": 17, "steak": 18, "icecream": 19, "eggstall": 20}
RISE = {"steak"}                      # 主體由下往上淡入（設計稿第 18 頁的備註）
W, H = 1080, 1920
COLORS = 96

# 版面座標沿用 12/12 小圖（334×592）量的位置，用比例換算到大圖
W0, H0 = 334, 592
TRACK = (42, 18, 282, 39)             # 進度條裡面（清空範圍）
EMPTY_X = 200                         # 第 9 頁進度條這一欄還沒填，當「空格」
TRI = (274, 551, 310, 573)            # 對話框右下的 ▼
GEO = {"back": (2, 10, 34, 46), "music": (300, 8, 334, 48), "text": (33, 349, 296, 566)}


def pct(box, sx=1 / W0, sy=1 / H0):
    x0, y0, x1, y1 = box
    return {"x": round(x0 * sx * 100, 3), "y": round(y0 * sy * 100, 3),
            "w": round((x1 - x0) * sx * 100, 3), "h": round((y1 - y0) * sy * 100, 3)}


# 12/22：改用客戶 12/21 更新的 手機板.ai（向量），直接關掉反鋸齒畫成 1080×1920：
# 顏色跟設計稿一模一樣（之前從 jpg 縮小再壓 96 色，仙人掌的粉紅花、路牌的咖啡色被併成暗紅）
AI_SRC = r"D:\大專檔案-20261003T125815Z-1-001\我方產出\新素材\手機板_1221.ai"
_ai_cache = {}


def load(n):
    if n not in _ai_cache:
        import fitz
        fitz.TOOLS.set_aa_level(0)
        page = fitz.open(AI_SRC)[n - 1]
        pm = page.get_pixmap(matrix=fitz.Matrix(W / page.rect.width, H / page.rect.height), alpha=False)
        _ai_cache[n] = np.frombuffer(pm.samples, np.uint8).reshape(pm.h, pm.w, 3).copy()
    return _ai_cache[n].copy()


def sc(a, box):
    """334×592 的框 → 這張大圖的像素框"""
    h, w = a.shape[:2]
    x0, y0, x1, y1 = box
    return round(x0 * w / W0), round(y0 * h / H0), round(x1 * w / W0), round(y1 * h / H0)


def clean(a, empty_col):
    x0, y0, x1, y1 = sc(a, TRACK)
    a[y0:y1, x0:x1] = empty_col[:y1 - y0, None, :]
    # ▼：只擦框裡（白底）的深色，不動框線
    tx0, ty0, tx1, ty1 = sc(a, TRI)
    reg = a[ty0:ty1, tx0:tx1]
    inner_bottom = ty1
    col = a[ty0:, (tx0 + tx1) // 2 - (tx1 - tx0)]       # ▼ 左邊一欄：白底往下第一個不白的就是框線
    for i, c in enumerate(col):
        if c.min() < 200:
            inner_bottom = ty0 + i
            break
    reg[:inner_bottom - ty0] = 255
    return a


def quant(im):
    """256 色以內就原樣保留（不併色）；超過才減色"""
    if len(im.getcolors(256) or []) > 0:
        return im.convert("RGB")
    return im.quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


def small(a):
    im = Image.fromarray(a)
    return im if im.size == (W, H) else im.resize((W, H), Image.LANCZOS)


def bar_fill():
    a = load(20)
    x0, y0, x1, y1 = sc(a, TRACK)
    hdr = a[y0:y1].astype(int)
    cyan = (hdr[..., 1] > 170) & (hdr[..., 2] > 170) & (hdr[..., 0] < 140)
    # 12/20：去掉零星雜點（之前把上方一顆雜點也算進範圍，滿格圖整個往下偏、蓋到外框）
    from scipy import ndimage
    lab, n = ndimage.label(cyan)
    if n:
        sizes = ndimage.sum(cyan, lab, range(1, n + 1))
        cyan = np.isin(lab, 1 + np.where(sizes >= 0.2 * sizes.max())[0])
    cols = np.where(cyan.any(axis=0))[0]
    starts = [c for c in cols if c - 1 not in set(cols)]
    pitch = (starts[-1] - starts[0]) / (len(starts) - 1)
    rgba = np.zeros(hdr.shape[:2] + (4,), np.uint8)
    rgba[cyan, :3] = hdr[cyan]
    rgba[cyan, 3] = 255
    last = rgba[:, starts[-1]:starts[-1] + int(pitch)].copy()   # 第 20 頁是 13 格，照間距補到滿
    s = int(round(starts[-1] + pitch))
    while s + last.shape[1] <= x1 + 2:
        seg = rgba[:, s:s + last.shape[1]]
        seg[:] = np.maximum(seg, last[:, :seg.shape[1]])
        s = int(round(s + pitch))
    ys, xs = np.where(rgba[..., 3] > 0)
    fx0, fx1, fy0, fy1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    h, w = a.shape[:2]
    out = Image.fromarray(rgba[fy0:fy1, fx0:fx1], "RGBA")
    out = out.resize((max(1, round((fx1 - fx0) * W / w)), max(1, round((fy1 - fy0) * H / h))), Image.LANCZOS)
    out.save(os.path.join(OUT, "bar_fill_m.png"), optimize=True)
    return pct((fx0, fy0 + y0, fx1, fy1 + y0), 1 / w, 1 / h)


def even_bar_fill(w=776, h=29, n=12):
    """12/20：滿格圖重畫成 12 格等寬（12 題，答一題亮一格）（原本照設計稿補格，最後一格比較寬），尺寸剛好等於背景的槽"""
    a = np.zeros((h, w, 4), np.uint8)
    a[...] = (0, 245, 230, 255)
    for k in range(1, n):                                  # 12/22 客戶：格線加粗（1px → 5px）
        c = round(k * w / n)
        a[:, c - 2:c + 3] = (0, 150, 160, 255)
    Image.fromarray(a, "RGBA").save(os.path.join(OUT, "bar_fill_m.png"), optimize=True)


def save_rgba(arr, name):
    Image.fromarray(arr, "RGBA").save(os.path.join(OUT, name), optimize=True)


def eggroll_fx(a):
    """把兩瓶醬從圖上切下來（可以動），原位用盤子 180° 對稱的另一邊補回來；淋上去的醬沿用舊版圖，照蛋餅位置換算"""
    h, w = a.shape[:2]
    f = a.astype(int)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    zone = np.zeros((h, w), bool)
    zone[int(h * 0.36):int(h * 0.56), int(w * 0.70):] = True
    bg_brown = (np.abs(f - [155, 108, 16]).sum(axis=2) < 40)
    plate = (b > 200) & (g > 200)                             # 盤子的淡藍
    strip = (np.abs(f - [228, 175, 82]).sum(axis=2) < 40)     # 對話框外圍的黃色（12/21 AI 版會落在範圍裡）
    bott = zone & ~bg_brown & ~plate & ~strip
    bott = ndimage.binary_opening(bott, iterations=3)
    big, _ = ndimage.label(ndimage.binary_dilation(bott, iterations=30))   # 瓶身的亮邊和瓶身分開時也併成一塊
    sz = np.bincount(big.ravel())
    sz[0] = 0
    both = big == np.argmax(sz)
    # 12/22：新 AI 檔兩瓶貼在一起 → 每個像素照顏色分成紅（番茄醬）或橘褐（醬油膏），
    # 分不出來的（白邊等）跟最近的那一邊
    rr = np.maximum(r, 1)
    body = both & bott
    red_px = body & ((g < rr * 0.3) & (np.abs(g - b) < 30) | (r > 200) & (np.abs(g - b) < 30) & (g < 180))
    org_px = body & (g >= rr * 0.3) & (g <= rr * 0.8) & (b < g)
    _, (iy, ix) = ndimage.distance_transform_edt(~(red_px | org_px), return_indices=True)
    is_red = red_px[iy, ix]                                   # 每個點跟最近的「確定顏色」走（外圈也是）
    lab = np.zeros((h, w), int)
    lab[both & is_red] = 1
    lab[both & ~is_red] = 2
    keep = [1, 2]
    # 盤子中心：淡藍盤子遮罩的外框中心
    pm = plate.copy()
    pm[:int(h * 0.05)] = False
    pm[int(h * 0.56):] = False
    ys, xs = np.where(pm)
    cx2, cy2 = xs.min() + xs.max(), ys.min() + ys.max()       # 中心 ×2
    filled = a.copy()
    bottles = {}
    for k in keep:
        m = ndimage.binary_dilation(bott, iterations=2) & (lab == k) & ~plate
        ys, xs = np.where(m)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        reg = a[y0:y1, x0:x1]
        mm = m[y0:y1, x0:x1]
        name = "ketchup" if (reg[mm][:, 0].astype(int) - reg[mm][:, 1]).mean() > 120 else "soy"
        rgba = np.dstack([reg, np.where(mm, 255, 0).astype(np.uint8)])
        nw, nh = round((x1 - x0) * W / w), round((y1 - y0) * H / h)
        save_rgba(np.asarray(Image.fromarray(rgba, "RGBA").resize((nw, nh), Image.LANCZOS)), f"fx_eggroll_{name}.png")
        bottles[name] = {"src": f"fx_eggroll_{name}.png", **pct((x0, y0, x1, y1), 1 / w, 1 / h)}
        yy, xx = np.where(m)
        filled[yy, xx] = a[np.clip(cy2 - yy, 0, h - 1), np.clip(cx2 - xx, 0, w - 1)]
    # 淋醬：舊版（12/1）圖的位置是佔舊蛋餅場景的百分比 → 用兩張圖蛋餅的外框換算
    old = json.loads(open(os.path.join(ROOT, "js", "scenes.js"), encoding="utf-8").read().split("=", 1)[1].rstrip().rstrip(";"))
    old_sauce = old["fx"]["eggroll"]["sauce"]["sauces"]
    ob = egg_bbox(np.asarray(Image.open(os.path.join(OUT, "eggroll_old.png")).convert("RGB")))
    nb = egg_bbox(a)
    sauces = {}
    for k, gg in old_sauce.items():
        def mx(v):
            return (v / 100 - ob[0]) / (ob[2] - ob[0]) * (nb[2] - nb[0]) + nb[0]

        def my(v):
            return (v / 100 - ob[1]) / (ob[3] - ob[1]) * (nb[3] - nb[1]) + nb[1]
        x0, y0 = mx(gg["x"]), my(gg["y"])
        x1, y1 = mx(gg["x"] + gg["w"]), my(gg["y"] + gg["h"])
        sauces[k] = {"src": gg["src"], **pct((x0, y0, x1, y1), 1, 1)}
    return filled, {"bottles": bottles, "sauces": sauces}


def egg_bbox(a):
    """蛋餅的外框（0～1 比例）：圖上方（進度條以下、對話框以上）不是盤子淡藍、也不是底色的最大一塊"""
    h, w = a.shape[:2]
    f = a.astype(int)
    bg = f[int(h * 0.3), 3]                                   # 左邊緣的底色
    m = ~((f[..., 2] > 200) & (f[..., 1] > 200)) & (np.abs(f - bg).sum(axis=2) > 60)
    m[:int(h * 0.075)] = False
    m[int(h * 0.5):] = False
    m[:, int(w * 0.86):] = False                              # 右下的醬瓶不算
    m = ndimage.binary_opening(m, iterations=2)
    lab, _ = ndimage.label(ndimage.binary_dilation(m, iterations=3))
    big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
    ys, xs = np.where(lab == big)
    return xs.min() / w, ys.min() / h, (xs.max() + 1) / w, (ys.max() + 1) / h


def rise_layer(im, name):
    b = np.asarray(im).copy()
    bg = b[round(H * 200 / H0), 10].copy()
    top, bottom = round(60 * H / H0), round(326 * H / H0)
    diff = np.abs(b[top:bottom].astype(int) - bg).sum(axis=2) > 24
    lab, _ = ndimage.label(diff)
    big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
    mask = ndimage.binary_fill_holes(ndimage.binary_dilation(lab == big, iterations=4))
    full = np.zeros(b.shape[:2], bool)
    full[top:bottom] = mask
    ys, xs = np.where(full)
    rx0, rx1, ry0, ry1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    layer = np.zeros((ry1 - ry0, rx1 - rx0, 4), np.uint8)
    layer[..., :3] = b[ry0:ry1, rx0:rx1]
    layer[..., 3] = np.where(full[ry0:ry1, rx0:rx1], 255, 0)
    save_rgba(layer, f"rise_{name}.png")
    b[full] = bg
    return Image.fromarray(b), dict(pct((rx0, ry0, rx1, ry1), 1 / W, 1 / H), src=f"rise_{name}.png")


def make_egg():
    """第 20 頁攤子上那顆蛋：黃色外框＋淡色蛋殼＋藍點。蛋的下半部被招牌擋住，
    切到最寬那一列為止，下面照像素格補一個圓弧（殼色＋一格黃框），存成透明圖"""
    a = load(20)                                           # 用原圖切（邊緣清楚），最後再縮
    h, w = a.shape[:2]
    f = a.astype(int)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    yel = (r > 200) & (g > 180) & (b < 90)
    shell = (r > 190) & (g > 230) & (b > 220)
    spot = (r < 140) & (g > 180) & (b > 220)
    m = (yel | shell | spot)
    zone = np.zeros((h, w), bool)
    zone[int(h * 0.06):int(h * 0.3), int(w * 0.3):int(w * 0.7)] = True
    m &= zone
    lab, _ = ndimage.label(m)
    big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
    egg = ndimage.binary_fill_holes(lab == big)
    widths = egg.sum(axis=1)
    cut = int(np.argmax(widths)) + 1                       # 最寬那列以下是招牌（或柱子），不要
    while cut < h and widths[cut] >= widths.max() * 0.97:
        cut += 1
    egg[cut:] = False
    ys, xs = np.where(egg)
    x0, x1, y0 = xs.min(), xs.max() + 1, ys.min()
    # 像素格大小：黃框的厚度（最左那欄連續黃色的寬）
    row = yel[cut - 3, x0:x1]
    P = int(np.argmax(~row)) if row[0] and not row.all() else round(w / 92)
    cx, R = (x0 + x1) / 2, (x1 - x0) / 2
    depth = int(R * 0.9)
    H2 = cut - y0 + depth + P
    rgba = np.zeros((H2, x1 - x0, 4), np.uint8)
    rgba[:cut - y0, ..., :3] = a[y0:cut, x0:x1]
    rgba[:cut - y0, ..., 3] = np.where(egg[y0:cut, x0:x1], 255, 0)
    shell_c = np.median(a[egg & shell], axis=0).astype(np.uint8)
    yel_c = np.median(a[egg & yel], axis=0).astype(np.uint8)
    for k in range(0, depth + P, P):                       # 下半圓：每 P 列算一次半寬，對齊像素格
        t = min(1.0, (k + P) / depth)
        half = int(R * np.sqrt(max(0.0, 1 - t * t)) // P * P)
        yy = cut - y0 + k
        if half <= 0:
            break
        l, rr = int(cx - half) - x0, int(cx + half) - x0
        rgba[yy:yy + P, l:rr, :3] = yel_c
        rgba[yy:yy + P, l:rr, 3] = 255
        if rr - l > 2 * P:
            rgba[yy:yy + P, l + P:rr - P, :3] = shell_c
    # 整顆蛋的外圈一格統一成黃框（原圖右邊那段框色偏淡，沒被選進來）；順便去掉黏在旁邊的小星星
    body = ndimage.binary_opening(rgba[..., 3] > 0, structure=np.ones((P, P)))
    rgba[~body] = 0
    ring = body & ~ndimage.binary_erosion(body, structure=np.ones((2 * P - 1, 2 * P - 1)))
    rgba[ring, :3] = yel_c
    last = np.where(rgba[..., 3].any(axis=1))[0].max()
    bottom = rgba[last - P + 1:last + 1]                   # 最下面一排全改黃框
    bottom[bottom[..., 3] > 0, :3] = yel_c
    im = Image.fromarray(rgba[:last + 1], "RGBA")
    im = im.resize((round(im.width * W / w), round(im.height * H / h)), Image.LANCZOS)
    im.save(os.path.join(OUT, "egg.png"), optimize=True)
    print("egg", im.size, "grid", P)


def make_trans():
    """轉場頁（第 6 頁白天、第 16 頁晚上）：中間那行字擦掉（每列換成該列最常見的顏色），網頁上再疊自己的字"""
    out = {}
    for name, n in (("trans_day", 6), ("trans_night", 16)):
        a = np.asarray(small(load(n))).copy()
        h = a.shape[0]
        band = a[int(h * 0.38):int(h * 0.62)]
        med = np.median(band, axis=1, keepdims=True)
        diff = np.abs(band.astype(int) - med).sum(axis=2) > 40
        diff = ndimage.binary_dilation(diff, iterations=3)
        text_px = band[diff & (np.abs(band.astype(int) - med).sum(axis=2) > 40)]
        col = np.median(text_px, axis=0) if len(text_px) else np.array([255, 255, 255])
        band[diff] = np.broadcast_to(med, band.shape)[diff]
        Image.fromarray(a).quantize(64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(
            os.path.join(OUT, name + ".png"), optimize=True)
        out[name] = "#%02x%02x%02x" % tuple(int(v) for v in col)
        print(name, "字色", out[name])
    return out


def main():
    a9 = load(9)
    tx0, ty0, tx1, ty1 = sc(a9, TRACK)
    empty_col = a9[ty0:ty1, round(EMPTY_X * a9.shape[1] / W0)].copy()
    geo = {k: pct(v) for k, v in GEO.items()}
    bar_fill()
    even_bar_fill()
    # 12/20：滿格圖直接對齊背景上的槽（內側 x 136–911、y 70–98，1080×1920），
    # 第 20 頁設計稿裡的青色格子位置跟其他頁的槽差了約 10px，用它會歪
    geo["bar"] = {"x": 136 / 10.8, "y": 70 / 19.2, "w": 776 / 10.8, "h": 29 / 19.2}
    geo["rise"] = {}
    geo["fx"] = {}
    geo["actors"] = {}                                    # 舊版沙漠的蛋（另外切出來的角色）新圖已經畫在背景裡
    old_egg = os.path.join(OUT, "eggroll_old.png")
    if not os.path.exists(old_egg):                       # 淋醬位置要對照舊蛋餅圖，第一次跑時留一份
        os.replace(os.path.join(OUT, "eggroll.png"), old_egg)
    for name, n in SCENES.items():
        a = clean(load(n), empty_col)
        if name == "eggroll":
            a, geo["fx"]["eggroll"] = eggroll_fx(a)
            geo["fx"]["eggroll"] = {"sauce": geo["fx"]["eggroll"]}
        im = quant(small(a))
        if name in RISE:
            im, geo["rise"][name] = rise_layer(im, name)
        im.save(os.path.join(OUT, name + ".png"), optimize=True)
        print(name, os.path.getsize(os.path.join(OUT, name + ".png")) // 1024, "KB")
    make_egg()
    geo["trans"] = make_trans()                           # 轉場頁原稿的字色，網頁照用
    geo["scenes"] = sorted(SCENES)
    with open(os.path.join(ROOT, "js", "scenes_m.js"), "w", encoding="utf-8") as f:
        f.write("// 由 tools/make_scenes_hd.py 自動產生，請勿手改。手機版設計稿（12/17 高解析）的版面位置，佔 9:16 場景的百分比。\n")
        f.write("window.SCENE_GEO_M = " + json.dumps(geo, ensure_ascii=False, indent=1) + ";\n")


if __name__ == "__main__":
    main()
