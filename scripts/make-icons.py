# 앱 아이콘 PNG를 그린다. 설치형 PWA는 192·512 PNG가 있어야 설치 단추가 뜬다
# public/icon.svg와 같은 모양을 Pillow로 다시 그려 외부 변환 도구 없이 만든다
from pathlib import Path
from PIL import Image, ImageDraw

BG = (29, 43, 36)
BODY = (242, 200, 75)
INK = (29, 43, 36)


def draw(size: int) -> Image.Image:
    s = size / 64
    img = Image.new('RGB', (size, size), BG)
    d = ImageDraw.Draw(img)
    d.ellipse([12 * s, 21 * s, 52 * s, 55 * s], fill=BODY)
    d.line([22 * s, 23 * s, 26 * s, 12 * s, 31 * s, 22 * s], fill=BODY, width=round(4 * s), joint='curve')
    d.line([33 * s, 22 * s, 39 * s, 11 * s, 42 * s, 23 * s], fill=BODY, width=round(4 * s), joint='curve')
    for cx in (26, 40):
        d.ellipse([(cx - 6) * s, 30 * s, (cx + 6) * s, 42 * s], fill=(255, 255, 255))
        d.ellipse([(cx + 3 - 3) * s, 32 * s, (cx + 3 + 3) * s, 38 * s], fill=INK)
    d.arc([30 * s, 42 * s, 36 * s, 47 * s], 20, 160, fill=INK, width=max(1, round(2 * s)))
    return img


out = Path(__file__).resolve().parent.parent / 'public'
for size in (192, 512):
    draw(size).save(out / f'icon-{size}.png', optimize=True)
    print(f'icon-{size}.png')
