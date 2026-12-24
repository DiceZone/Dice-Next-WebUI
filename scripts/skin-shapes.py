"""产生 skins/shapes.json：等高线图块与装饰文字的字母轮廓，WebUI 与 App 共用。

只在需要更换图案或字母时运行：python scripts/skin-shapes.py
需要 numpy、matplotlib、fontTools。
粗体字母取自 @fontsource/inter，等宽字母取自 @fontsource/jetbrains-mono（均为 SIL Open Font License 1.1）。
"""
import json
import re
from pathlib import Path
from xml.etree import ElementTree

import matplotlib
import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TILE = 1000
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#%&()+-./:<>?[]_|'*="


# 细线字母：自行绘制的方正线条，零带有斜线，页码组合里的编号也使用它。只有中心线，绘制时描边。
LINE = {
    ' ': [300, ''],
    '/': [780, 'M55 1000L655 0'],
    '0': [780, 'M65 205Q65 65 205 65L435 65Q575 65 575 205L575 795Q575 935 435 935L205 935Q65 935 65 795ZM185 745L455 255'],
    '1': [610, 'M20 190L235 65L235 935M0 935L470 935'],
    '2': [780, 'M65 260L65 205Q65 65 205 65L435 65Q575 65 575 205L575 350Q575 430 515 490L130 845Q65 905 65 935L635 935'],
    '3': [780, 'M65 240L65 205Q65 65 205 65L435 65Q575 65 575 205L575 350Q575 490 435 490L190 490M435 490Q575 490 575 630L575 795Q575 935 435 935L205 935Q65 935 65 795L65 760'],
    '4': [780, 'M300 0L65 700L640 700M460 430L460 1000'],
    '5': [780, 'M605 65L75 65L75 430L435 430Q575 430 575 570L575 795Q575 935 435 935L205 935Q65 935 65 795L65 760'],
    '6': [780, 'M575 240L575 205Q575 65 435 65L205 65Q65 65 65 205L65 795Q65 935 205 935L435 935Q575 935 575 795L575 580Q575 440 435 440L65 440'],
    '7': [780, 'M0 65L570 65L570 210L250 1000'],
    '8': [780, 'M205 65L435 65Q560 65 560 190L560 350Q560 475 435 475L205 475Q80 475 80 350L80 190Q80 65 205 65ZM205 475Q65 475 65 615L65 795Q65 935 205 935L435 935Q575 935 575 795L575 615Q575 475 435 475'],
    '9': [780, 'M65 760L65 795Q65 935 205 935L435 935Q575 935 575 795L575 205Q575 65 435 65L205 65Q65 65 65 205L65 420Q65 560 205 560L575 560'],
    "A": [780, 'M65 1000L65 205Q65 65 205 65L435 65Q575 65 575 205L575 1000M65 560L575 560'],
    "B": [780, 'M65 935L65 65L405 65Q535 65 535 195L535 345Q535 475 405 475L65 475M405 475L435 475Q575 475 575 615L575 795Q575 935 435 935L0 935'],
    "C": [770, 'M575 260L575 205Q575 65 435 65L205 65Q65 65 65 205L65 795Q65 935 205 935L435 935Q575 935 575 795L575 740'],
    "D": [780, 'M65 65L435 65Q575 65 575 205L575 795Q575 935 435 935L65 935Z'],
    "E": [720, 'M575 65L65 65L65 935L575 935M65 490L510 490'],
    "F": [700, 'M575 65L65 65L65 1000M65 490L510 490'],
    "G": [780, 'M575 260L575 205Q575 65 435 65L205 65Q65 65 65 205L65 795Q65 935 205 935L435 935Q575 935 575 795L575 520L340 520'],
    "H": [780, 'M65 0L65 1000M575 0L575 1000M65 490L575 490'],
    "I": [270, 'M65 0L65 1000'],
    "J": [750, 'M545 0L545 795Q545 935 405 935L175 935Q35 935 35 795L35 720'],
    "K": [760, 'M65 0L65 1000M565 0L65 580M245 370L600 1000'],
    "L": [690, 'M65 0L65 935L570 935'],
    "M": [900, 'M65 1000L65 205Q65 65 205 65L555 65Q695 65 695 205L695 1000M380 65L380 700'],
    "N": [780, 'M65 0L65 1000M575 0L575 1000M65 90L575 910'],
    "O": [780, 'M205 65L435 65Q575 65 575 205L575 795Q575 935 435 935L205 935Q65 935 65 795L65 205Q65 65 205 65Z'],
    "P": [760, 'M65 1000L65 65L435 65Q575 65 575 205L575 420Q575 560 435 560L65 560'],
    "Q": [780, 'M205 65L435 65Q575 65 575 205L575 795Q575 935 435 935L205 935Q65 935 65 795L65 205Q65 65 205 65ZM390 720L620 1000'],
    "R": [780, 'M65 1000L65 65L435 65Q575 65 575 205L575 420Q575 560 435 560L65 560M370 560L580 1000'],
    "S": [780, 'M575 240L575 205Q575 65 435 65L205 65Q65 65 65 205L65 350Q65 490 205 490L435 490Q575 490 575 630L575 795Q575 935 435 935L205 935Q65 935 65 795L65 760'],
    "T": [740, 'M0 65L640 65M320 65L320 1000'],
    "U": [780, 'M65 0L65 795Q65 935 205 935L435 935Q575 935 575 795L575 0'],
    "V": [740, 'M30 0L320 930L610 0'],
    "W": [900, 'M65 0L65 795Q65 935 205 935L555 935Q695 935 695 795L695 0M380 300L380 935'],
    "X": [740, 'M50 0L590 1000M590 0L50 1000'],
    "Y": [740, 'M40 0L320 520L600 0M320 520L320 1000'],
    "Z": [730, 'M40 65L570 65L50 935L600 935'],
    "!": [270, 'M65 0L65 680M65 860L65 1000'],
    "#": [760, 'M230 120L150 880M490 120L410 880M40 360L620 360M20 640L600 640'],
    "%": [840, 'M610 0L90 1000M65 65L245 65L245 305L65 305ZM455 695L635 695L635 935L455 935Z'],
    "&": [800, 'M630 1000L195 400L195 205Q195 65 305 65Q425 65 425 205Q425 330 225 500Q65 620 65 740Q65 935 265 935Q500 935 600 600'],
    "(": [390, 'M270 0Q65 250 65 500Q65 750 270 1000'],
    ")": [390, 'M20 0Q225 250 225 500Q225 750 20 1000'],
    "*": [720, 'M320 120L320 640M95 250L545 510M545 250L95 510'],
    "+": [740, 'M320 200L320 800M20 500L620 500'],
    "-": [600, 'M20 500L480 500'],
    ".": [270, 'M65 860L65 1000'],
    ":": [270, 'M65 260L65 400M65 700L65 840'],
    "<": [700, 'M560 160L80 500L560 840'],
    "=": [680, 'M20 360L560 360M20 640L560 640'],
    ">": [700, 'M60 160L540 500L60 840'],
    "?": [760, 'M65 240L65 205Q65 65 205 65L435 65Q575 65 575 205L575 330Q575 420 500 470L320 590L320 700M320 860L320 1000'],
    "[": [400, 'M290 65L65 65L65 935L290 935'],
    "]": [400, 'M20 65L245 65L245 935L20 935'],
    "_": [740, 'M0 935L640 935'],
    "|": [270, 'M65 -60L65 1060'],
    "'": [270, 'M65 0L65 260'],
}


def contour() -> str:
    """上下左右都能无缝拼接的等高线，边长 1000。"""
    rng = np.random.default_rng(20)
    grid = np.linspace(-0.05, 1.05, 265)  # 画出边界再由图块裁切，接缝处才平滑
    x, y = np.meshgrid(grid, grid)
    field = np.zeros_like(x)
    for kx in range(-4, 5):
        for ky in range(-4, 5):
            distance = np.hypot(kx, ky)
            if 0 < distance <= 4.2:
                field += rng.normal() / distance ** 1.5 * np.cos(2 * np.pi * (kx * x + ky * y) + rng.uniform(0, 2 * np.pi))
    levels = np.linspace(field.min(), field.max(), 15)[1:-1]
    out = []
    for level in plt.contour(x, y, field, levels=levels).allsegs:
        for line in level:
            points = line * TILE
            length = np.hypot(*np.diff(points, axis=0).T).sum()
            if length < 60:
                continue
            closed = np.allclose(points[0], points[-1])
            count = max(6, int(length / 32))
            steps = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(points, axis=0).T))])
            at = np.linspace(0, steps[-1], count + 1)
            line = np.stack([np.interp(at, steps, points[:, i]) for i in (0, 1)], axis=1)
            middle = (line[:-1] + line[1:]) / 2
            f = lambda p: f'{round(p[0])} {round(p[1])}'  # noqa: E731
            if closed:
                out.append(f'M{f(middle[0])}' + ''.join(f'Q{f(line[i])} {f(middle[i % count])}' for i in range(1, count + 1)))
            else:
                out.append(f'M{f(line[0])}L{f(middle[0])}' + ''.join(f'Q{f(line[i])} {f(middle[i])}' for i in range(1, count)) + f'L{f(line[-1])}')
    return ''.join(out)


class Pen(BasePen):
    """y 轴向下，大写字母的高度为 1000。"""

    def __init__(self, glyphs, scale, cap):
        super().__init__(glyphs)
        self.out, self.at = [], lambda p: f'{round(p[0] * scale)} {round((cap - p[1]) * scale)}'

    def _moveTo(self, p): self.out.append('M' + self.at(p))
    def _lineTo(self, p): self.out.append('L' + self.at(p))
    def _qCurveToOne(self, c, p): self.out.append(f'Q{self.at(c)} {self.at(p)}')
    def _curveToOne(self, a, b, p): raise ValueError('cubic')
    def _closePath(self): self.out.append('Z')


def glyphs(file: str) -> dict:
    font = TTFont(ROOT / 'node_modules/@fontsource' / file)
    names, shapes, cap = font.getBestCmap(), font.getGlyphSet(), font['OS/2'].sCapHeight
    scale, result = 1000 / cap, {' ': [round(shapes[names[32]].width * 1000 / cap), '']}
    for char in CHARS:
        glyph, pen = shapes[names[ord(char)]], Pen(shapes, scale, cap)
        glyph.draw(pen)
        result[char] = [round(glyph.width * scale), ''.join(pen.out)]
    return result


def d20() -> list:
    """把项目图标的三角面合成单色路径，与字母使用同一个等比坐标系。"""
    icon = ElementTree.parse(ROOT / 'public/favicon.svg').getroot()
    _, _, width, height = map(float, icon.attrib['viewBox'].split())
    scale = TILE / height
    paths = []
    for polygon in icon.iter('{http://www.w3.org/2000/svg}polygon'):
        coords = [round(float(v) * scale) for v in polygon.attrib['points'].split()]
        paths.append('M' + 'L'.join(f'{x} {y}' for x, y in zip(coords[::2], coords[1::2])) + 'Z')
    return [round(width * scale), ''.join(paths)]


def circle(x: float, y: float, r: float) -> str:
    """八段二次曲线，与真圆相差不到半径的千分之一。"""
    at = lambda angle, reach: f'{round(x + reach * np.cos(angle))} {round(y + reach * np.sin(angle))}'  # noqa: E731
    step = np.pi / 4
    return f'M{at(0, r)}' + ''.join(f'Q{at((i + .5) * step, r / np.cos(step / 2))} {at((i + 1) * step, r)}' for i in range(8)) + 'Z'


def block(x: float, y: float, w: float, h: float, corners) -> str:
    """圆角方块，圆角依次为左上、右上、右下、左下。"""
    tl, tr, br, bl = corners if isinstance(corners, (list, tuple)) else [corners] * 4
    return (f'M{x + tl} {y}L{x + w - tr} {y}Q{x + w} {y} {x + w} {y + tr}L{x + w} {y + h - br}Q{x + w} {y + h} {x + w - br} {y + h}'
            f'L{x + bl} {y + h}Q{x} {y + h} {x} {y + h - bl}L{x} {y + tl}Q{x} {y} {x + tl} {y}Z')


def words(text: str, x: float, y: float, cap: float, face: dict) -> str:
    """一行文字的轮廓。"""
    out, scale = '', cap / TILE
    for char in text:
        advance, path = face[char]
        numbers = iter([round(x + float(v) * scale) if i % 2 == 0 else round(y + float(v) * scale) for i, v in enumerate(re.findall(r'-?\d+', path))])
        out += re.sub(r'-?\d+', lambda _: str(next(numbers)), path)
        x += advance * scale
    return out


def bands(face: dict) -> dict:
    """斜排字带里的图形与各行的内容。图形高度均为 1000，重叠处镂空。

    每组是一行特大字、紧接着的中字与两行小字，下方留空；两组轮流排列，向同一方向移动。
    size 为相对特大字高度的倍数，gap 为相对本行高度的最小间隔，after 为与下一行的距离。
    内容里 $text 是皮肤指定的文字，以 = 开头的是文字，| 分隔两行，其余是图形的名称。
    """
    ring = circle(500, 500, 500) + circle(500, 500, 225) + circle(500, 500, 150)
    leaves = block(0, 0, 860, 1000, [40, 40, 40, 700]) + block(950, 0, 860, 1000, [40, 40, 700, 40])
    bars = ''.join(block(0, y, w, 270, 50) for y, w in ((0, 1500), (365, 1500), (730, 1050)))
    slashes = ''.join(f'M{x + 260} 0L{x + 560} 0L{x + 300} 1000L{x} 1000Z' for x in (0, 420, 840))
    dice = block(0, 0, 1000, 1000, 190) + ''.join(circle(x, y, 95) for x, y in ((270, 270), (730, 270), (500, 500), (270, 730), (730, 730)))
    tag = block(0, 0, 1330, 1000, 110) + ''.join(words(text, 130, 120 + row * 270, 220, face) for row, text in enumerate(('DICE!', 'NEXT', 'D100')))
    return {'shapes': {'ring': [1000, ring], 'leaves': [1810, leaves], 'bars': [1500, bars], 'slashes': [1400, slashes], 'dice': [1000, dice],
                       'tag': [1330, tag], 'd20': d20()},
            'groups': [
                [{'size': 1, 'gap': .16, 'after': .11, 'items': ['$text', 'ring', 'leaves']},
                 {'size': .3, 'gap': .3, 'after': .1, 'items': ['=ROLL:D100', 'slashes', '=[20]', 'dice', '=TRPG', 'tag', 'bars']},
                 {'size': .2, 'gap': 2, 'after': .5, 'items': ['=EVERY STORY STARTS WITH A SINGLE ROLL.|NOBODY AT THE TABLE KNOWS HOW IT ENDS.',
                                                             '=THE KEEPER ASKS. THE DICE ANSWER.|CRITICAL OR FUMBLE: THE TALE GOES ON.']}],
                [{'size': .62, 'gap': .3, 'after': .1, 'items': ['d20', '=LET IT ROLL', 'dice', 'tag', 'ring']},
                 {'size': .24, 'gap': .4, 'after': .55, 'items': ['bars', '=DICE:NEXT', 'slashes', '=D4 D6 D8 D10 D12', 'ring', 'tag']}]]}


def signs() -> dict:
    """“需要留意”标记的外形、感叹号的一竖与一点，画在 1000×900 的范围里。"""
    return {'body': 'M150 0L850 0Q1000 0 930 130L580 830Q500 960 420 830L70 130Q0 0 150 0Z', 'bar': block(405, 100, 190, 410, 90), 'dot': circle(500, 680, 95)}


bold = glyphs('inter/files/inter-latin-800-normal.woff')
shapes = {'contour': contour(), 'glyphs': bold,
          'mono': glyphs('jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff'), 'line': LINE, 'bands': bands(bold), 'signs': signs()}
(ROOT / 'skins/shapes.json').write_text(json.dumps(shapes, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
print({key: len(json.dumps(value)) for key, value in shapes.items()})
