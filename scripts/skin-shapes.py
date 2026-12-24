"""产生 skins/shapes.json：等高线图块与装饰文字的字母轮廓，WebUI 与 App 共用。

只在需要更换图案或字母时运行：python scripts/skin-shapes.py
需要 numpy、matplotlib、fontTools。
粗体字母取自 @fontsource/inter，等宽字母取自 @fontsource/jetbrains-mono（均为 SIL Open Font License 1.1）。
"""
import json
from pathlib import Path

import matplotlib
import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TILE = 1000
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#%&()+-./:<>?[]_|'*="


# 页码组合里的编号：自行绘制的方正线条，零带有斜线。只有中心线，绘制时描边。
DIGITS = {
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


shapes = {'contour': contour(), 'glyphs': glyphs('inter/files/inter-latin-800-normal.woff'),
          'mono': glyphs('jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff'), 'digits': DIGITS}
(ROOT / 'skins/shapes.json').write_text(json.dumps(shapes, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
print({key: len(json.dumps(value)) for key, value in shapes.items()})
