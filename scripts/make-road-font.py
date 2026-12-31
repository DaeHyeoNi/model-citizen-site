# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]"]
# ///
"""Do Hyeon(OFL 1.1)을 세로로 늘여 노면 글자 비율의 표제 서체를 만든다.

사용법: uv run scripts/make-road-font.py <DoHyeon-Regular.ttf> fonts/ModelCitizenRoad.woff2
결과 파일은 저장소에 들어 있으므로 비율을 바꿀 때만 다시 실행한다.
"""

import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

STRETCH = 1.7
NAME = "Model Citizen Road"

source, target = sys.argv[1:3]
font = TTFont(source)
glyphs = font.getGlyphSet()
table = font["glyf"]
stretched = {}
for name in font.getGlyphOrder():
    recording = DecomposingRecordingPen(glyphs)
    glyphs[name].draw(recording)
    pen = TTGlyphPen(None)
    recording.replay(TransformPen(pen, (1, 0, 0, STRETCH, 0, 0)))
    stretched[name] = pen.glyph()
for name, glyph in stretched.items():
    table[name] = glyph

for attribute in ("ascent", "descent"):
    setattr(font["hhea"], attribute, round(getattr(font["hhea"], attribute) * STRETCH))
for attribute in ("sTypoAscender", "sTypoDescender", "usWinAscent", "usWinDescent"):
    setattr(font["OS/2"], attribute, round(getattr(font["OS/2"], attribute) * STRETCH))
for hinting in ("fpgm", "prep", "cvt ", "gasp", "DSIG"):
    if hinting in font:
        del font[hinting]
for record in list(font["name"].names):
    if record.nameID in (1, 4, 16):
        font["name"].setName(NAME, record.nameID, record.platformID, record.platEncID, record.langID)
    elif record.nameID == 6:
        font["name"].setName(NAME.replace(" ", "") + "-Regular", 6, record.platformID, record.platEncID, record.langID)
font.flavor = "woff2"
font.save(target)
