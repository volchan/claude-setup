#!/usr/bin/env python3
"""Annotated showcase page from a spec (JSON) -> HTML; render.sh turns it into a PNG with headless Chrome.

Spec (paths relative to the spec's folder):
{
  "size": [3240, 3330],
  "title": "Temps · la feuille Atiméüs dans Herdr", "subtitle": "…",
  "crops": "crops",                                   # folder of the cropped captures
  "heads": [[80, 150, "PANNEAU"]],                    # small section headings
  "images": [{"id": "P", "file": "panel.png", "x": 830, "y": 150, "w": 347, "h": 344, "scale": 1.6, "radius": 20}],
  "notes": [                                          # a label with a line to a point of an image (image pixels, unscaled)
    {"img": "P", "at": [120, 19], "label": [330, 150], "title": "Mois et année", "desc": "ligne 1\\nligne 2",
     "align": "right", "w": 420}                      # align right: text ends at label.x + w, the line leaves from its right
  ],
  "stacks": [                                         # labels stacked to the right of an image, spaced automatically
    {"img": "E", "dx": 36, "w": 330, "gap": 125, "items": [[205, 85, "Semaine", "clic pour changer\\nde jour"]]}
  ],
  "captions": [{"label": [80, 990], "title": "1 · Projet sans space", "desc": "…", "w": 416}]   # text only
}
"""
import html
import json
import sys
from pathlib import Path

STYLE = """
*{margin:0;padding:0;box-sizing:border-box}
body{width:%(W)dpx;height:%(H)dpx;background:#141824;font-family:'SF Mono',Menlo,monospace;position:relative;overflow:hidden}
.i{position:absolute;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.45),0 0 0 1px rgba(162,155,254,.18)}
.i img{width:100%%;height:100%%;display:block}
.n{position:absolute}
.n b{display:block;font-size:25px;font-weight:600;color:#a9a3ff;letter-spacing:.2px;margin-bottom:6px;white-space:nowrap}
.n span{display:block;font-size:19px;line-height:1.45;color:#8f95aa;white-space:pre-line}
.r{text-align:right}
.h{position:absolute;font-size:17px;letter-spacing:3px;color:#5d6380}
.t{position:absolute;left:80px;top:40px;font-size:40px;font-weight:700;color:#e6e6f5}
.st{position:absolute;left:80px;top:96px;font-size:20px;color:#8f95aa}
svg{position:absolute;left:0;top:0}
"""


def main(spec_path: str, out_path: str) -> None:
    spec_file = Path(spec_path).resolve()
    spec = json.loads(spec_file.read_text(encoding="utf-8"))
    crops = (spec_file.parent / spec.get("crops", "crops")).resolve()
    W, H = spec["size"]
    images = {i["id"]: i for i in spec.get("images", [])}

    def point(img_id, at):
        i = images[img_id]
        s = i.get("scale", 1)
        return i["x"] + at[0] * s, i["y"] + at[1] * s

    notes = list(spec.get("notes", []))
    for st in spec.get("stacks", []):
        i = images[st["img"]]
        s, last = i.get("scale", 1), -10**9
        x = i["x"] + i["w"] * s + st.get("dx", 36)
        for tx, ty, title, desc in sorted(st["items"], key=lambda it: it[1]):
            ly = max(last + st.get("gap", 125), i["y"] + ty * s - 18)
            notes.append({"img": st["img"], "at": [tx, ty], "label": [x, ly], "title": title, "desc": desc, "w": st.get("w", 330)})
            last = ly

    out = ['<!doctype html><html><head><meta charset="utf-8"><style>%s</style></head><body>' % (STYLE % {"W": W, "H": H})]
    if spec.get("title"):
        out.append(f'<div class="t">{html.escape(spec["title"])}</div>')
    if spec.get("subtitle"):
        out.append(f'<div class="st">{html.escape(spec["subtitle"])}</div>')
    for i in images.values():
        s = i.get("scale", 1)
        out.append(f'<div class="i" style="left:{i["x"]}px;top:{i["y"]}px;width:{i["w"] * s}px;height:{i["h"] * s}px;'
                   f'border-radius:{i.get("radius", 12)}px"><img src="file://{crops / i["file"]}"></div>')

    lines = []
    for n in notes + [dict(c, caption=True) for c in spec.get("captions", [])]:
        lx, ly = n["label"]
        cls = "n r" if n.get("align") == "right" else "n"
        out.append(f'<div class="{cls}" style="left:{lx}px;top:{ly}px;width:{n.get("w", 420)}px">'
                   f'<b>{html.escape(n["title"])}</b><span>{html.escape(n.get("desc", ""))}</span></div>')
        if n.get("caption"):
            continue
        tx, ty = point(n["img"], n["at"])
        if n.get("align") == "right":
            ax, ay = lx + n.get("w", 420) + 18, ly + 16
        elif lx < tx < lx + n.get("w", 420) and ly > ty:  # label below its point: the line leaves from its top
            ax, ay = lx + 8, ly - 12
        else:
            ax, ay = lx - 18, ly + 16
        lines.append((ax, ay, tx, ty))

    out.append(f'<svg width="{W}" height="{H}">')
    for ax, ay, tx, ty in lines:
        out.append(f'<line x1="{ax}" y1="{ay}" x2="{tx}" y2="{ty}" stroke="#a9a3ff" stroke-opacity=".75" stroke-width="2"/>'
                   f'<circle cx="{tx}" cy="{ty}" r="11" fill="#1d2133" fill-opacity=".55" stroke="#a9a3ff" stroke-width="2.5"/>'
                   f'<circle cx="{tx}" cy="{ty}" r="3.5" fill="#a9a3ff"/><circle cx="{ax}" cy="{ay}" r="3" fill="#a9a3ff"/>')
    out.append("</svg>")
    for x, y, text in spec.get("heads", []):
        out.append(f'<div class="h" style="left:{x}px;top:{y}px">{html.escape(text)}</div>')
    out.append("</body></html>")
    Path(out_path).write_text("\n".join(out), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
