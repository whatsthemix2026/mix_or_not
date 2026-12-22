"""12/18 客戶核對圖（網頁\\你的段落文字 的複本）紅字要的場景動畫：從 12/17 高解析稿切出會動的部分。

先跑 tools/make_scenes_hd.py，再跑這支（會重寫幾張場景底圖：把要動的東西從底圖擦掉，另存成圖層）：
  python tools/make_anims.py

產出：
  assets/scenes/an_*.png      各場景會動的圖層（星星、紅色符號、箭頭、主角、咖哩、眨眼…）
  assets/scenes/fx_puff.png   白煙、fx_bubble.png 沸騰泡泡（共用的小像素圖）
  assets/scenes/fx_icecream.png  冰淇淋擠出來的分格圖（作答後播）
  assets/scenes/fx_eggroll_sauce_*.png  蛋餅的 S 型醬（取代舊的鋸齒）
  js/anims.js                 位置與種類，網頁讀這個檔
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_scenes_hd as hd  # noqa: E402

OUT, ROOT = hd.OUT, hd.ROOT
W, H = hd.W, hd.H
U = W / 80                     # 設計稿一個像素格 = 13.5px（1080 寬）
NAVY_TOL = 40


def P(v, total):
    return round(v / total * 100, 3)


def box_pct(x0, y0, x1, y1):
    return {"x": P(x0, W), "y": P(y0, H), "w": P(x1 - x0, W), "h": P(y1 - y0, H)}


_empty = None


def base(name):
    """跟 make_scenes_hd 一樣的流程做出底圖（已量化），回傳 RGB 陣列"""
    global _empty
    if _empty is None:
        a9 = hd.load(9)
        tx0, ty0, tx1, ty1 = hd.sc(a9, hd.TRACK)
        _empty = a9[ty0:ty1, round(hd.EMPTY_X * a9.shape[1] / hd.W0)].copy()
    a = hd.clean(hd.load(hd.SCENES[name]), _empty)
    return np.array(hd.quant(hd.small(a)))


def erase(img, mask):
    """把 mask 的像素換成最近的非 mask 像素（像素風不會糊）"""
    _, (iy, ix) = ndimage.distance_transform_edt(mask, return_indices=True)
    out = img.copy()
    out[mask] = img[iy[mask], ix[mask]]
    return out


def cut(img, mask, name, pad=0):
    """mask 範圍切成透明圖層，回傳位置（百分比）"""
    ys, xs = np.where(mask)
    x0, x1, y0, y1 = max(0, xs.min() - pad), min(W, xs.max() + 1 + pad), max(0, ys.min() - pad), min(H, ys.max() + 1 + pad)
    rgba = np.dstack([img[y0:y1, x0:x1], np.where(mask[y0:y1, x0:x1], 255, 0).astype(np.uint8)])
    Image.fromarray(rgba, "RGBA").save(os.path.join(OUT, name), optimize=True)
    return dict(src=name, **box_pct(x0, y0, x1, y1))


def save_base(name, img):
    Image.fromarray(img).save(os.path.join(OUT, name + ".png"), optimize=True)


def small_parts(mask, max_area):
    lab, n = ndimage.label(mask)
    sizes = np.bincount(lab.ravel())
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes[1:] <= max_area
    return keep[lab], lab


def twinkle_groups(img, mask, prefix, groups=3):
    """一堆小亮點（星星、燈泡）分成幾組，每組一張圖層，網頁上錯開閃"""
    lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=2))
    out = []
    for g in range(groups):
        ids = [i for i in range(1, n + 1) if i % groups == g]
        m = np.isin(lab, ids) & mask
        if m.any():
            out.append(dict(t="img", cls="an-tw", d=round(g * 0.55, 2), **cut(img, m, f"{prefix}{g}.png")))
    return out


def sky_stars(img, y0, y1, x0=0, x1=W):
    """深藍夜空裡的小星星：黃／橘／白的小塊，四周大多是夜空色"""
    f = img.astype(int)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    navy = (b > 50) & (r < 60) & (g < 40)
    star = ((r > 170) & (g > 110) & (b < 160)) | ((r > 200) & (g > 200) & (b > 200))
    zone = np.zeros(star.shape, bool)
    zone[y0:y1, x0:x1] = True
    star &= zone
    small, lab = small_parts(star, 4000)
    keep = np.zeros_like(small)
    for i, sl in enumerate(ndimage.find_objects(lab)):
        if sl is None or not small[sl].any():
            continue
        ys, xs = sl
        ring = navy[max(0, ys.start - 14):ys.stop + 14, max(0, xs.start - 14):xs.stop + 14]
        if ring.mean() > 0.45:
            keep[sl] |= lab[sl] == i + 1
    return keep


# ---------- 共用小圖：白煙、泡泡 ----------

def grid_sprite(rows, colors, cell):
    h, w = len(rows), len(rows[0])
    a = np.zeros((h, w, 4), np.uint8)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in colors:
                a[y, x] = colors[ch]
    return Image.fromarray(a, "RGBA").resize((round(w * cell), round(h * cell)), Image.NEAREST)


def make_common():
    puff = grid_sprite(["..###..", ".#####.", "#######", "####:##", ".#:::#."],
                       {"#": (255, 255, 255, 250), ":": (214, 224, 234, 250)}, U)
    puff.save(os.path.join(OUT, "fx_puff.png"), optimize=True)
    bub = grid_sprite([".##.", "#..#", "#..#", ".##."], {"#": (255, 255, 255, 230)}, U * 0.75)
    bub.save(os.path.join(OUT, "fx_bubble.png"), optimize=True)


def puff(x, y, w, n=4, dur=2.6, rise=4.2, spread=0.6):
    """x,y＝冒煙的位置（場景 px）、w＝一團煙的寬；rise＝往上飄幾個「煙高」"""
    return dict(t="puff", x=P(x - w / 2, W), y=P(y - w * 5 / 7, H), w=P(w, W), n=n, dur=dur, rise=rise, spread=spread)


def bubbles(pts, w=U * 4):
    return dict(t="bubble", w=P(w, W), pts=[[P(x - w / 2, W), P(y - w / 2, H)] for x, y in pts])


# ---------- 各場景 ----------

def market():
    # 蛋餅攤（中間那攤）冒白煙
    return [puff(560, 880, 150, n=4, dur=2.8, rise=2.6), puff(660, 890, 110, n=3, dur=2.4, rise=2.6)]


def smoke():
    # 遠方那團白煙：從樓頂繼續往上冒
    return [puff(650, 730, 210, n=5, dur=3.8, rise=2.6, spread=0.8), puff(520, 700, 160, n=4, dur=3.3, rise=2.8)]


def curry2():
    img = base("curry2")
    items = []
    # 12/22 客戶：男生的咖哩不要動（拿掉翻面）
    # 女生眨眼（12/21 新圖 11-2）：眉毛下緣到眼睛下緣這一帶，除了膚色和腮紅以外全部蓋成膚色，
    # 最下面一格畫閉眼的線。圖層做成整塊不透明、比眼睛大一圈（邊緣跟背景一模一樣），
    # 疊上去時才不會因為縮放差半格露出細線
    fx0, fy0, fx1, fy1 = 200, 540, 368, 618               # 圖層範圍
    ex0, ey0, ex1, ey1 = 214, 562, 356, 604               # 要蓋掉的眼睛帶
    patch = img[fy0:fy1, fx0:fx1].copy()
    reg = patch[ey0 - fy0:ey1 - fy0, ex0 - fx0:ex1 - fx0]
    rf = reg.astype(int)
    cols, counts = np.unique(rf.reshape(-1, 3), axis=0, return_counts=True)
    skin = cols[np.argmax(counts)]
    blush = (rf[..., 0] > 200) & (rf[..., 1] < 175) & (rf[..., 1] > 110)
    keep = (np.abs(rf - skin).sum(axis=2) < 10) | blush
    dark_or_white = (rf.max(axis=2) < 70) | (rf.min(axis=2) > 200)
    eye = dark_or_white & ~keep
    lab, n = ndimage.label(eye)
    spans = []
    for k in range(1, n + 1):
        ys, xs = np.where(lab == k)
        if len(xs) >= 50:
            spans.append((xs.min(), xs.max() + 1))
    reg[eye] = skin
    ly1 = reg.shape[0]
    ly0 = ly1 - round(U)
    for a0, a1 in spans:
        reg[ly0:ly1, a0:a1] = (5, 4, 3)
    Image.fromarray(patch).save(os.path.join(OUT, "an_curry2_blink.png"), optimize=True)
    items.append(dict(t="img", cls="an-blink", d=0, src="an_curry2_blink.png", **box_pct(fx0, fy0, fx1, fy1)))
    return items


def red_mask(img, x0, y0, x1, y1):
    f = img.astype(int)
    m = np.zeros(f.shape[:2], bool)
    m[y0:y1, x0:x1] = True
    return m & (f[..., 0] > 200) & (f[..., 1] < 80) & (f[..., 2] < 80)


def hotpot():
    img = base("hotpot")
    marks = red_mask(img, 700, 120, 1080, 460)
    lay = cut(img, marks, "an_hotpot_marks.png")
    img = erase(img, ndimage.binary_dilation(marks, iterations=2))
    save_base("hotpot", img)
    pts = [(180, 600), (300, 760), (230, 860), (380, 520), (140, 760), (330, 640),     # 紅湯
           (560, 560), (700, 700), (620, 840), (760, 560), (520, 700), (680, 900)]     # 白湯
    return [dict(t="img", cls="an-flash", d=0, **lay), bubbles(pts),
            puff(300, 360, 150, n=4, dur=3.0, rise=1.4), puff(620, 360, 150, n=4, dur=3.4, rise=1.4)]


def taro():
    img = base("taro")
    arrow = red_mask(img, 330, 180, 640, 420)
    lay = cut(img, arrow, "an_taro_arrow.png")
    img = erase(img, ndimage.binary_dilation(arrow, iterations=2))
    save_base("taro", img)
    pts = [(220, 640), (320, 780), (250, 900), (360, 560), (520, 620), (600, 780), (540, 900), (640, 600)]
    return [dict(t="img", cls="an-nudge", d=0, **lay), bubbles(pts),
            puff(280, 480, 140, n=3, dur=3.0, rise=1.6), puff(560, 480, 140, n=3, dur=3.3, rise=1.6)]


def ai_without(n, box):
    """把 AI 第 n 頁最上層、整組落在 box 裡的向量（角色）拿掉重畫。
    回傳 (拿掉後的圖, 角色的範圍遮罩)，都是 1080×1920。角色後面原本被擋住的背景就會露出來"""
    import fitz
    fitz.TOOLS.set_aa_level(0)
    page = fitz.open(hd.AI_SRC)[n - 1]
    dr = page.get_drawings()
    x0, y0, x1, y1 = box
    inside = [x["rect"].x0 >= x0 and x["rect"].x1 <= x1 and x["rect"].y0 >= y0 and x["rect"].y1 <= y1 for x in dr]
    start = len(dr)
    while start > 0 and inside[start - 1]:               # 最後面連續一整段都在框裡＝角色
        start -= 1
    mat = fitz.Matrix(W / page.rect.width, H / page.rect.height)

    def redraw(idx):
        doc = fitz.open()
        pg = doc.new_page(width=page.rect.width, height=page.rect.height)
        sh = pg.new_shape()
        for i in idx:
            x = dr[i]
            for it in x["items"]:
                if it[0] == "l":
                    sh.draw_line(it[1], it[2])
                elif it[0] == "re":
                    sh.draw_rect(it[1])
                elif it[0] == "qu":
                    sh.draw_quad(it[1])
                elif it[0] == "c":
                    sh.draw_bezier(it[1], it[2], it[3], it[4])
            sh.finish(fill=x["fill"], color=None, even_odd=x["even_odd"], fill_opacity=x["fill_opacity"] or 1,
                      closePath=x["closePath"])
        sh.commit()
        pm = pg.get_pixmap(matrix=mat, alpha=False)
        return np.frombuffer(pm.samples, np.uint8).reshape(pm.h, pm.w, 3).copy()

    full, bare = redraw(range(len(dr))), redraw(range(start))
    return bare, np.abs(full.astype(int) - bare).sum(axis=2) > 0


def nightmarket():
    img = base("nightmarket")
    # 12/22：主角直接從 AI 向量拿掉（之前用照透視補畫，右下的藍色小招牌被補掉了）
    bare, M = ai_without(hd.SCENES["nightmarket"], (460, 495, 840, 1010))
    lay = cut(img, M, "an_nightmarket_walker.png")
    img[M] = bare[M]
    # 12/22 客戶：兩個紅燈籠跟蛋招牌一樣一亮一暗
    f = img.astype(int)
    red = (f[..., 0] > 190) & (f[..., 1] < 80) & (f[..., 2] < 80)
    zone = np.zeros(red.shape, bool)
    zone[380:620, 250:850] = True
    lab, n = ndimage.label(ndimage.binary_closing(red & zone, np.ones((15, 15))))
    sizes = np.bincount(lab.ravel())
    sizes[0] = 0
    lanterns = []
    for k in np.argsort(sizes)[::-1][:2]:
        if sizes[k] < 800:
            continue
        lan = ndimage.binary_fill_holes(lab == k) & (red | ((f[..., 0] > 200) & (f[..., 1] > 100) & (f[..., 2] < 60)))
        lan = ndimage.binary_fill_holes(lan)               # 紅色燈身＋中間的橘色條
        lanterns.append(dict(t="img", cls="an-glow", d=0, **cut(img, lan, "an_nightmarket_lantern%d.png" % len(lanterns))))
    stars = sky_stars(img, 90, 420)
    items = lanterns + [dict(t="img", cls="an-walk", d=0, **lay)] + twinkle_groups(img, stars, "an_nightmarket_star")
    img = erase(img, ndimage.binary_dilation(stars, iterations=2))
    save_base("nightmarket", img)
    return items


def eggstall():
    img = base("eggstall")
    f = img.astype(int)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    items = []
    # 蛋招牌發光：整顆蛋切一層（底圖不動），網頁上一亮一暗
    egg = np.zeros(r.shape, bool)
    egg[150:460, 440:700] = True
    egg &= ((r > 200) & (g > 180) & (b < 90)) | ((r > 190) & (g > 230) & (b > 220)) | ((r < 140) & (g > 180) & (b > 220))
    lab, _ = ndimage.label(egg)
    s = np.bincount(lab.ravel())
    s[0] = 0
    egg = ndimage.binary_fill_holes(lab == np.argmax(s))
    yel_rows = np.where((egg & (r > 200) & (g > 180) & (b < 90)).any(axis=1))[0]
    egg[yel_rows.max() + 1:] = False                     # 黃框最下面那列以下是招牌底座，不算蛋
    items.append(dict(t="img", cls="an-glow", d=0, **cut(img, egg, "an_eggstall_egg.png")))
    # 星星（夜空裡的小黃點）
    stars = sky_stars(img, 90, 1000)
    stars &= ~ndimage.binary_dilation(egg, iterations=20)
    # 兩側樹枝上的小燈：在左右兩區、不是夜空也不是綠樹的小亮點
    zone = np.zeros(r.shape, bool)
    zone[300:560, :250] = True
    zone[300:560, 830:] = True
    navy = (b > 50) & (r < 60) & (g < 40)
    bright = (f.max(axis=2) > 150) & ~navy & ~((g > r + 30) & (g > b))
    lights, _ = small_parts(bright & zone & ~stars, 1500)
    items += twinkle_groups(img, stars, "an_eggstall_star")
    for it in twinkle_groups(img, lights, "an_eggstall_light", groups=2):
        it["cls"] = "an-blinklight"
        items.append(it)
    img = erase(img, ndimage.binary_dilation(stars | lights, iterations=2))
    save_base("eggstall", img)
    return items


def steak():
    # 牛排由下往上淡入後：鐵板上的醬冒泡、牛排冒煙（等淡入結束再開始）
    pts = [(170, 760), (330, 830), (520, 860), (760, 840), (900, 720), (140, 600)]
    it = [bubbles(pts), puff(330, 560, 150, n=4, dur=3.0, rise=1.8), puff(480, 540, 120, n=3, dur=2.6, rise=1.8)]
    for x in it:
        x["after"] = 1.3
    return it


def icecream():
    """作答後：中間出口下面先出現紙杯，冰淇淋一圈一圈擠上去（5 格分格圖）"""
    c = U * 1.8                                      # 放大一點才看得清楚
    cw, ch = 9, 11                                   # 每格 9×11 個像素格
    frames = []
    V, S, O, CUP, CUP2 = (255, 247, 230, 255), (236, 214, 186, 255), (20, 16, 24, 255), (236, 64, 84, 255), (255, 255, 255, 255)
    tiers = [(1, 7, 7), (2, 6, 5), (3, 5, 3)]        # (第幾層, 寬, 由下往上的列)
    for k in range(5):
        a = np.zeros((ch, cw, 4), np.uint8)
        # 紙杯（下面 3 列）
        for yy, (l, rr) in zip(range(8, 11), [(1, 8), (1, 8), (2, 7)]):
            a[yy, l:rr] = CUP
            a[yy, l] = O
            a[yy, rr - 1] = O
        a[9, 3:6] = CUP2
        a[10, 2:7] = O
        if k >= 1 and k < 4:                         # 出口流下來的那條
            a[0:8 - (k - 1) * 2, 4] = V
        for t, wdt, row in tiers:
            if k > t:
                l = (cw - wdt) // 2
                a[row, l:l + wdt] = V
                a[row, l] = O
                a[row, l + wdt - 1] = O
                a[row - 1, l + 1:l + wdt - 1] = S if t == 1 else V
        if k == 4:
            a[1, 4] = V
            a[0, 4] = O
        frames.append(a)
    sheet = np.hstack(frames)
    Image.fromarray(sheet, "RGBA").resize((round(sheet.shape[1] * c), round(ch * c)), Image.NEAREST).save(
        os.path.join(OUT, "fx_icecream.png"), optimize=True)
    cx, top = 630, 668                               # 中間出口的位置
    w, h = cw * c, ch * c
    return [dict(t="seq", cls="an-ice", src="fx_icecream.png", frames=5, **box_pct(cx - w / 2, top, cx + w / 2, top + h))]


def eggroll_sauce():
    """S 型的醬：沿著蛋餅從左下到右上的波浪，畫在像素格上；另外給瓶子走的路線"""
    js = open(os.path.join(ROOT, "js", "scenes_m.js"), encoding="utf-8").read()
    geo = json.loads(js[js.index("=") + 1:js.rindex(";")])["fx"]["eggroll"]["sauce"]["sauces"]
    paths = {}
    colors = {"ketchup": ((228, 36, 40), (255, 128, 118)), "soy": ((108, 56, 22), (170, 98, 50))}
    for k, gk in geo.items():
        w, h = round(gk["w"] / 100 * W), round(gk["h"] / 100 * H)
        gx, gy = int(w / U * 1.0), int(h / U * 1.0)
        a = np.zeros((gy + 1, gx + 1, 4), np.uint8)
        pts = []
        dxp, dyp = 0.88 * w, -0.64 * h                           # 沿蛋餅的斜線（左下 → 右上）
        L = np.hypot(dxp, dyp)
        nxp, nyp = -dyp / L, dxp / L                             # 法向量
        for t in np.linspace(0, 1, 400):
            off = 0.15 * h * np.sin(2 * np.pi * 2.25 * t)
            xp = 0.06 * w + dxp * t + nxp * off
            yp = 0.82 * h + dyp * t + nyp * off
            x, y = min(max(xp / w, 0), 0.97), min(max(yp / h, 0), 0.95)
            pts.append((x, y))
            cx, cy = int(x * gx), int(y * gy)
            main, hi = colors[k]
            a[cy:cy + 2, cx:cx + 2] = (*main, 255)
        for (x, y) in pts[::9]:                                  # 上緣點幾個亮色
            cx, cy = int(x * gx), int(y * gy)
            if a[cy, cx, 3]:
                a[cy, cx] = (*colors[k][1], 255)
        Image.fromarray(a, "RGBA").resize((w, h), Image.NEAREST).save(
            os.path.join(OUT, f"fx_eggroll_sauce_{k}.png"), optimize=True)
        paths[k] = [[round(x + 1 / gx, 3), round(y + 1 / gy, 3)] for x, y in pts[::25]]
    return {"path": paths}


def desert():
    """12/19 客戶：沙漠路牌上的蛋換回之前的顏色（亮紅斑點、偏橘的黃），只改蛋的範圍，形狀不動"""
    img = base("desert")
    x0, y0, x1, y1 = 590, 660, 760, 900
    reg = img[y0:y1, x0:x1].astype(int)
    yellow = (reg[..., 0] > 190) & (reg[..., 1] > 140) & (reg[..., 2] < 60)
    ys = np.where(yellow.any(axis=1))[0]
    top, bot = ys.min(), ys.max() + 1                 # 蛋的上下（下面的路牌柱子同色，不能動）
    cmap = {(109, 37, 47): (229, 1, 0), (253, 221, 0): (252, 220, 73), (235, 196, 17): (254, 208, 1),
            (223, 175, 14): (248, 179, 0), (202, 154, 24): (244, 150, 0)}
    sub = img[y0 + top:y0 + bot, x0:x1]
    for src, dst in cmap.items():
        m = (np.abs(sub.astype(int) - src).sum(axis=2) < 24)
        sub[m] = dst
    save_base("desert", img)
    return []


def main():
    make_common()
    anim = {
        "market": market(),
        "smoke": smoke(),
        "curry2": curry2(),
        "hotpot": hotpot(),
        "taro": taro(),
        "nightmarket": nightmarket(),
        "eggstall": eggstall(),
        "steak": steak(),
        "icecream": icecream(),
        "eggroll": eggroll_sauce(),
    }
    with open(os.path.join(ROOT, "js", "anims.js"), "w", encoding="utf-8") as f:
        f.write("// 由 tools/make_anims.py 自動產生，請勿手改。12/18 核對圖的場景動畫，位置為佔 9:16 場景的百分比。\n")
        f.write("window.SCENE_ANIM = " + json.dumps(anim, ensure_ascii=False, indent=1) + ";\n")
    for k, v in anim.items():
        n = len(v) if isinstance(v, list) else 1
        print(k, n, "個圖層")


if __name__ == "__main__":
    main()
