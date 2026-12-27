"""把 Logo 画成喷漆的样子，输出透明的 WebP。

用法：python scripts/skin-spray.py public/favicon.svg skins/street/images/logo-spray.webp
来源也可以是透明底的 PNG，整个图案由上而下从亮黄过渡到青柠绿；CatOfficial 的图案就是这样产生的。
需要 numpy、opencv-python、Pillow。
"""
import re, sys
import cv2
import numpy as np
from PIL import Image

SIZE, SCALE, TILT = 720, 2, -16
rng = np.random.default_rng(20)
big = SIZE * SCALE


def noise(cell, seed):
    """平滑的随机起伏，平均为 0，幅度约为 1。"""
    side = big // cell + 3
    grid = np.random.default_rng(seed).normal(size=(side, side)).astype(np.float32)
    return cv2.resize(grid, (big, big), interpolation=cv2.INTER_CUBIC)


def blur(image, sigma):
    return cv2.GaussianBlur(image, (0, 0), sigma)


def facets_of(source):
    svg = open(source, encoding='utf-8').read()
    tones = dict(re.findall(r'\.(cls-\d+)\{fill:#([0-9a-f]+);\}', svg))
    facets = []
    for name, points in re.findall(r'<polygon class="(cls-\d+)" points="([^"]+)"', svg):
        tone = tones[name]
        value = int(tone[0] * 2 if len(tone) == 3 else tone[:2], 16) / 255
        facets.append((value, np.array(points.split(), np.float32).reshape(-1, 2)))
    return facets


def main(source, target):
    # 模板：切面之间的缝隙略微加宽，留作没有喷到的地方。
    middle, zoom = np.array([163.21 / 2, 144.61 / 2]), big * 0.70 / 163.21
    turn = np.deg2rad(TILT)
    spin = np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
    bright = np.array([255, 236, 0]) / 255
    lime = np.array([155, 205, 0]) / 255
    deep = np.array([52, 88, 0]) / 255
    color, stencil = np.zeros((big, big, 3), np.float32), np.zeros((big, big), np.float32)
    if source.lower().endswith('.png'):
        alpha = np.asarray(Image.open(source).convert('RGBA'), np.float32)[..., 3] / 255
        rows, columns = np.nonzero(alpha.max(1) > .5)[0], np.nonzero(alpha.max(0) > .5)[0]
        alpha = np.pad(alpha[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1], 2)
        side = max(alpha.shape)
        move = cv2.getRotationMatrix2D((alpha.shape[1] / 2, alpha.shape[0] / 2), -TILT, big * 0.70 / side)
        move[:, 2] += [big * 0.5 - alpha.shape[1] / 2, big * 0.45 - alpha.shape[0] / 2]
        stencil = cv2.warpAffine(alpha, move, (big, big), flags=cv2.INTER_AREA)
        fall = np.clip((np.linspace(0, 1, big, dtype=np.float32) - 0.12) / 0.66, 0, 1)[:, None, None]
        color = np.broadcast_to(bright * (1 - fall) + lime * fall, (big, big, 3)).astype(np.float32).copy()
    for value, points in [] if source.lower().endswith('.png') else facets_of(source):
        inner = points.mean(0) + (points - points.mean(0)) * 0.965
        at = ((inner - middle) @ spin.T * zoom + [big * 0.5, big * 0.45]).astype(np.float32)
        mask = np.zeros((big, big), np.float32)
        cv2.fillPoly(mask, [np.round(at * 16).astype(np.int32)], 1.0, cv2.LINE_AA, 4)
        tone = deep + (lime - deep) * min(1, value / .6) if value < .6 else lime + (bright - lime) * min(1, (value - .6) / .33)
        color = color * (1 - mask[..., None]) + tone * mask[..., None]
        stencil = np.maximum(stencil, mask)

    # 边缘：模板没有完全贴住墙面，漆会渗进去一点。
    wobble = noise(22 * SCALE, 1) * 1.9 * SCALE + noise(5 * SCALE, 2) * .55 * SCALE
    ys, xs = np.mgrid[0:big, 0:big].astype(np.float32)
    warp = lambda image: cv2.remap(image, xs + wobble, ys + noise(17 * SCALE, 3) * 1.6 * SCALE, cv2.INTER_LINEAR)
    paint = warp(blur(stencil, 1.1 * SCALE))
    # 漆的厚薄：靠近喷头的地方厚，边上薄而且看得见颗粒。
    thick = 0.90 + noise(90 * SCALE, 4) * 0.10 + noise(30 * SCALE, 5) * 0.05
    grain = rng.random((big, big), np.float32)
    body = np.clip((paint - 0.30) * 2.4, 0, 1) * np.clip(thick, 0.62, 1)
    body *= np.where(grain < np.clip((0.90 - thick) * 1.3, 0, .4), 0.35, 1)

    # 雾：模板外围由密到疏的细小颗粒。
    solid = blur(warp(cv2.dilate(stencil, np.ones((9 * SCALE, 9 * SCALE)))), 3 * SCALE)
    mist = blur(solid, 26 * SCALE) * 0.62 + blur(solid, 62 * SCALE) * 0.36
    mist *= np.clip(1 + noise(70 * SCALE, 6) * 0.35, 0.3, 1.6)
    dots = cv2.resize(rng.random((SIZE, SIZE), np.float32), (big, big), interpolation=cv2.INTER_NEAREST)
    haze = np.where(dots < mist * 0.42, 0.45, 0) + mist * 0.22

    # 溅点：大小不一，离得越远越少。
    splash = np.zeros((big, big), np.float32)
    for _ in range(420):
        angle, far = rng.uniform(0, 2 * np.pi), big * (0.24 + abs(rng.normal(0, .13)))
        x, y = big * .5 + np.cos(angle) * far * 1.08, big * .45 + np.sin(angle) * far
        r = SCALE * min(5.5, 0.7 + rng.exponential(0.9))
        cv2.circle(splash, (int(x * 16), int(y * 16)), int(r * 16), float(rng.uniform(.55, 1)), -1, cv2.LINE_AA, 4)

    # 垂流：从图形下缘往下流，末端是一滴。
    drip = np.zeros((big, big), np.float32)
    lower = [(int(x), int(np.nonzero(stencil[:, int(x)] > .5)[0].max())) for x in np.linspace(big * .25, big * .72, 7) if (stencil[:, int(x)] > .5).any()]
    for (x, y), long, wide in zip(lower, [70, 128, 44, 168, 82, 146, 40], [4.4, 5.6, 3.6, 6.2, 4.4, 5.6, 3.6]):
        x += int(rng.uniform(-14, 14) * SCALE)
        steps = 60
        for i in range(steps + 1):
            t = i / steps
            w = wide * SCALE * (1.5 - 1.3 * t ** .35 + .55 * np.exp(-((t - .985) / .035) ** 2)) + .5
            cv2.circle(drip, (int((x + np.sin(t * 2.4 + x) * .9 * SCALE) * 16), int((y - 8 * SCALE + long * SCALE * t) * 16)), int(max(w, 1) * 16), 1.0, -1, cv2.LINE_AA, 4)
    drip = np.clip((blur(drip, .9 * SCALE) - .35) * 3, 0, 1) * .95

    # 颜色：雾与溅点是一种漆，切面保留各自的深浅。
    base = np.where(paint[..., None] > .5, np.dstack([warp(color[..., i]) for i in range(3)]) / np.maximum(warp(stencil), .35)[..., None], lime)
    base = np.clip(base, 0, 1)
    cover = np.clip(body, 0, 1)
    alpha = 1 - (1 - cover) * (1 - np.clip(haze, 0, .7)) * (1 - splash) * (1 - drip)
    tint = base * cover[..., None] + (1 - cover[..., None]) * (lime * .55 + bright * .45)
    tint = np.where((drip * (1 - cover))[..., None] > .3, lime * .75 + bright * .25, tint)
    tint *= (1 + noise(3 * SCALE, 8) * .025)[..., None]

    out = np.dstack([np.clip(tint, 0, 1), np.clip(alpha, 0, 1)]).astype(np.float32)
    out[..., :3] *= out[..., 3:]
    out = cv2.resize(out, (SIZE, SIZE), interpolation=cv2.INTER_AREA)
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    # 图的外缘淡出，不留下方形的边界。
    y, x = np.mgrid[0:SIZE, 0:SIZE] / (SIZE - 1) * 2 - 1
    out[..., 3] *= np.clip((1 - np.maximum(abs(x), abs(y))) * 9, 0, 1)
    image = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    image.save(target, 'WEBP', quality=72, alpha_quality=70, method=6)


main(sys.argv[1], sys.argv[2])
