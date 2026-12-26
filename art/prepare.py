"""Turn the painted artwork in art/source into the files the site uses.

    python3 art/prepare.py        (needs Pillow and numpy)

Every source is a 16:9 page exported from the Canva "Lyric Haiku artwork" file.
Any size works: replace the PNGs with larger exports and run this again.
Positions below are in units of a 596 x 336 page, whatever the export size.
"""
import json, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'art')
W, H = 596, 336
S = 2.5  # output pixels per unit
PW, PH = int(W * S), int(H * S)
PAPER = np.array([251, 249, 243])

# Foot of the trunk, how large to draw it (the leaning tree would reach the words), and which limb a twig belongs to: 0, 1, 2 carry the three
# lines of the poem from top to bottom, 3 is the rest of the crown.
TREES = {
    1: dict(foot=(428, 312), limb=lambda x, y: 3 if x > 388 or (x > 330 and y < 98)
            else 0 if y < (118 if x < 260 else 104) else 1 if y < (205 if x > 150 else 197) else 2),
    2: dict(foot=(472, 311), size=.82, limb=lambda x, y: 3 if x > 380
            else 0 if y < 92 else 1 if y < (165 if x > 150 else 182) else 2),
    3: dict(foot=(440, 309), limb=lambda x, y: 3 if x > 368 or (x > 318 and y < 78)
            else 0 if y < (134 if x < 200 else 118) else 1 if x < 130 or y < (225 if x < 215 else 190) else 2),
}


def page(name):
    return Image.open(os.path.join(HERE, 'source', name + '.png')).convert('RGB').resize((PW, PH), Image.LANCZOS)


def save(name, im, quality):
    path = os.path.join(OUT, name + '.webp')
    im.save(path, quality=quality, method=6)
    print(f'{name:10} {im.size} {os.path.getsize(path) // 1024} KB')


def spread(mask, k):
    return np.array(Image.fromarray((mask * 255).astype('uint8')).filter(ImageFilter.MaxFilter(2 * k + 1))) > 127


def lift(rgb, gain, white):
    """White paper to transparent, keeping the paint's own colour."""
    rgb = rgb.astype(float)
    rgb[rgb.min(2) > white] = 255
    a = np.clip((255 - rgb.min(2)) / 255 * gain, 0, 1)
    s = np.maximum(a, .02)[..., None]
    return np.dstack([np.clip((rgb - 255 * (1 - s)) / s, 0, 255), a * 255])


def wood(name):
    im = lift(np.array(page(name)), 1.55, 243)
    im[..., :3] = im[..., :3] * .8 + np.array([112, 84, 64]) * .27  # warm the bark
    im = Image.fromarray(np.clip(im, 0, 255).astype('uint8'))
    alpha = np.array(im.getchannel('A').resize((W, H), Image.BOX)) / 255
    return im, alpha


def twigs(alpha, reach, gap, keep):
    solid = alpha > .35
    thick = spread(~spread(~solid, 2), 4)
    ys, xs = np.nonzero((alpha > .16) & ~thick & reach)
    order = list(range(len(xs)))
    random.Random(5).shuffle(order)
    points = []
    for i in order:
        x, y = int(xs[i]), int(ys[i])
        if keep(x, y) and all((x - p[0]) ** 2 + (y - p[1]) ** 2 > gap ** 2 for p in points):
            points.append((x, y))
    return points


def trees():
    data = {}
    for n, tree in TREES.items():
        im, alpha = wood(f'tree-{n}')
        save(f'tree-{n}', im, 86)
        # How far along the wood each point is from the roots: the brush follows this.
        mask = alpha > .16
        walk = spread(mask, 2)
        far = np.full(mask.shape, -1)
        fx, fy = tree['foot']
        edge = np.zeros_like(mask)
        edge[fy - 14:fy + 12, fx - 34:fx + 36] = mask[fy - 14:fy + 12, fx - 34:fx + 36]
        far[edge] = steps = 0
        while edge.any():
            steps += 1
            edge = spread(edge, 1) & walk & (far < 0)
            far[edge] = steps
        grow = np.where(far < 0, 0, far) / steps
        for _ in range(14):
            wider = np.array(Image.fromarray((grow * 255).astype('uint8')).filter(ImageFilter.MaxFilter(3))) / 255
            grow = np.where(grow > 0, grow, wider)
        save(f'grow-{n}', Image.fromarray((grow * 255).astype('uint8')).convert('RGB'), 80)
        points = twigs(alpha, far > 0, 8, lambda x, y: y < fy - 22)
        limbs = [[], [], [], []]
        for x, y in points:
            limbs[tree['limb'](x, y)].append([x, y])
        print('   twigs per limb', [len(l) for l in limbs])
        data[n] = dict(foot=tree['foot'], size=tree.get('size', 1), limbs=limbs)
    return data


def branch():
    im, alpha = wood('branch')
    top, bottom = 100, 228
    save('branch', im.crop((0, int(top * S), PW, int(bottom * S))), 86)
    part = alpha[top:bottom]
    heavy = spread(~spread(~(part > .4), 1), 1)
    line = []
    for x in range(0, W, 12):  # middle of the bough, for the poem strings
        ys = np.nonzero(heavy[:, x:x + 12].any(1))[0]
        line.append(float(np.median(ys)) if len(ys) else (line[-1] if line else 80.))
    line = np.convolve(np.pad(line, 1, 'edge'), np.ones(3) / 3, 'valid')
    points = twigs(part, np.ones_like(part, bool), 9, lambda x, y: True)
    return dict(size=[W, bottom - top], line=[round(float(v)) for v in line], twigs=[list(p) for p in points])


def flowers():
    im = np.array(page('flowers')).astype(int)
    # Petals are nearly white too, so remove only the white that reaches the page edge.
    white = Image.fromarray(((im.min(2) > 243) * 255).astype('uint8')).copy()
    ImageDraw.floodfill(white, (int(350 * S), 4), 128)
    solid = np.array(white) != 128
    solid[:, :int(80 * S)] = False
    solid[:, int(510 * S):] = False
    soft = np.array(Image.fromarray((solid * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(.45 * S))) / 255
    a = np.clip((soft - .35) / .5, 0, 1)
    art = Image.fromarray(np.dstack([im, a * 255]).astype('uint8'))
    cell = 260
    k = 2 / S  # four stages by three poses, each in a 260 px cell
    sheet = Image.new('RGBA', (cell * 4, cell * 3))
    for r, (y0, y1) in enumerate([(5, 106), (108, 214), (220, 325)]):
        for c, (x0, x1) in enumerate([(90, 172), (195, 275), (295, 392), (398, 505)]):
            x0, x1, top, bottom = (int(v * S) for v in (x0, x1, y0, y1))
            q = a[top:bottom, x0:x1] > .5
            ys, xs = np.nonzero(q.sum(1) > 2)[0], np.nonzero(q.sum(0) > 2)[0]
            box = (x0 + xs[0] - 3, top + ys[0] - 3, x0 + xs[-1] + 4, top + ys[-1] + 4)
            part = art.crop(box)
            foot = (np.nonzero(q[ys[-1] - 5])[0].mean() + x0 - box[0]) * k
            part = part.resize((round(part.width * k), round(part.height * k)), Image.LANCZOS)
            # buds stand on their stem, the open flower sits on its centre
            at = (round(cell / 2 - foot), cell // 2 + 30 - part.height) if c < 3 else ((cell - part.width) // 2, (cell - part.height) // 2)
            tile = Image.new('RGBA', (cell, cell))
            tile.paste(part, at)
            sheet.paste(tile, (c * cell, r * cell))
    save('flowers', sheet, 88)


def washes():
    im = Image.fromarray(lift(np.array(page('washes')), 2.2, 251).astype('uint8'))
    sheet = Image.new('RGBA', (900, 560))
    for r, y in enumerate((14, 172)):
        for c, x in enumerate((55, 222, 378)):
            part = im.crop((int(x * S), int(y * S), int((x + 150) * S), int((y + 140) * S))).resize((300, 280), Image.LANCZOS)
            sheet.paste(part, (c * 300, r * 280))
    save('washes', sheet, 76)


def garden():
    im = np.array(page('garden')).astype(float)
    im[int(138 * S):int(162 * S), int(226 * S):int(268 * S)] = im[int(112 * S):int(136 * S), int(226 * S):int(268 * S)]  # birds, where words go
    own = np.median(im[int(10 * S):int(130 * S), int(30 * S):int(550 * S)], (0, 1))
    im = np.clip(im * PAPER / own, 0, 255)  # the painting's paper becomes the page's
    y = np.arange(PH) / PH
    fade = np.clip(y / .3, 0, 1) * np.clip((1 - y) / .07, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    save('garden', Image.fromarray(np.dstack([im, np.repeat(fade[:, None], PW, 1) * 255]).astype('uint8')), 84)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    data = dict(trees=trees(), branch=branch())
    flowers()
    washes()
    garden()
    with open(os.path.join(OUT, 'places.js'), 'w') as f:
        f.write('// Made by art/prepare.py: where flowers can grow on each painting.\nexport default ' + json.dumps(data, separators=(',', ':')) + '\n')
