# 字型瘦身：從 Cubic_11.woff2 裁出網站實際用到的字（index.html、js、css 裡出現的所有字元＋常用符號），
# 輸出 assets/fonts/Cubic_11_sub.woff2。網站先載這份小檔；沒收錄的字（例如使用者在意見箱打的字）
# 會自動改用完整字型 "Cubic 11 Full"，外觀一樣。改了文案後重跑一次：python tools/make_font_subset.py
import os, glob
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = [os.path.join(ROOT, "index.html")] + glob.glob(os.path.join(ROOT, "js", "*.js")) + glob.glob(os.path.join(ROOT, "css", "*.css"))
chars = set()
for f in files:
    chars |= set(open(f, encoding="utf-8").read())
chars |= {chr(c) for c in range(0x20, 0x7F)}                       # 英數符號
chars |= set("，。、！？：；「」『』（）《》〈〉…—～・·＋－×÷＝％＃＠＆＊／＼｜　０１２３４５６７８９")
chars = {c for c in chars if ord(c) >= 0x20}
src = os.path.join(ROOT, "assets", "fonts", "Cubic_11.woff2")
out = os.path.join(ROOT, "assets", "fonts", "Cubic_11_sub.woff2")
font = TTFont(src)
opt = subset.Options(); opt.flavor = "woff2"; opt.layout_features = ["*"]; opt.name_IDs = ["*"]; opt.notdef_outline = True
sub = subset.Subsetter(opt); sub.populate(text="".join(sorted(chars))); sub.subset(font)
font.flavor = "woff2"; font.save(out)
print(len(chars), "字元 →", os.path.getsize(out) // 1024, "KB（原檔", os.path.getsize(src) // 1024, "KB）")

# 完整字型加上 unicode-range（它實際有的字），遇到 ▶ 這種兩份都沒有的符號時，
# 瀏覽器就不會為了確認而把完整字型整包抓下來。瘦身版有的字瀏覽器本來就不會去找完整字型。
need = sorted(set(TTFont(src).getBestCmap()))
ranges, a = [], None
for i, c in enumerate(need):                          # 中文字區把間隔 64 以內的空洞併進去，範圍比較短；符號區用精確範圍
    if a is None: a = b = c
    elif c <= b + (64 if b >= 0x3400 else 1): b = c
    else: ranges.append((a, b)); a = b = c
if a is not None: ranges.append((a, b))
ur = ", ".join(f"U+{x:X}" if x == y else f"U+{x:X}-{y:X}" for x, y in ranges)
css_path = os.path.join(ROOT, "css", "style.css")
css = open(css_path, encoding="utf-8").read()
A, B = "/* FULL-RANGE-START */", "/* FULL-RANGE-END */"
i, j = css.index(A) + len(A), css.index(B)
css = css[:i] + "\n  unicode-range: " + ur + ";\n  " + css[j:]
open(css_path, "w", encoding="utf-8", newline="\n").write(css)
print("完整字型 unicode-range：", len(ranges), "段，", len(ur) // 1024, "KB 文字")
