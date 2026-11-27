#!/usr/bin/env python3
"""Generate the crimson glitch section banners used by README.md.

Every banner shares the 1200 px canvas of the telemetry cards so the left and
right edges of the whole profile line up as one frame.
"""

from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

SECTIONS = [
    ("01", "OPERATOR", "IDENTITY // HUMAN INTERFACE"),
    ("02", "SYSTEM TELEMETRY", "LIVE SIGNAL // GITHUB GRAPH"),
    ("03", "NEURAL LOADOUT", "LANGUAGE MASS // PUBLIC REPOS"),
    ("04", "CONTRIBUTION MATRIX", "365 CYCLES // DAILY SIGNAL"),
    ("05", "NEURAL NETWORK NODES", "PUBLIC REPOS // DIRECT UPLINK"),
    ("06", "UPLINK", "EXTERNAL CHANNELS // OPEN"),
]

TEMPLATE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 76" width="1200" height="76" role="img" aria-labelledby="hTitle hDesc">
  <title id="hTitle">{number} // {title}</title>
  <desc id="hDesc">Ultron Rogue Core section header: {subtitle}</desc>
  <defs>
    <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0B0E"/>
      <stop offset=".55" stop-color="#050505"/>
      <stop offset="1" stop-color="#0D0507"/>
    </linearGradient>
    <linearGradient id="redRail" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#E10600"/>
      <stop offset=".72" stop-color="#7E0303"/>
      <stop offset="1" stop-color="#7E0303" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="scan" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FF2A1A" stop-opacity="0"/>
      <stop offset=".45" stop-color="#FF2A1A" stop-opacity=".6"/>
      <stop offset="1" stop-color="#FF2A1A" stop-opacity="0"/>
    </linearGradient>
    <pattern id="grid" width="28" height="28" patternUnits="userSpaceOnUse">
      <path d="M28 0H0V28" fill="none" stroke="#1A1A22" stroke-width=".55" opacity=".55"/>
      <circle cx="0" cy="0" r=".7" fill="#26313D" opacity=".5"/>
    </pattern>
    <filter id="glow" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3.5" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="cut">
      <path d="M1 1H1176L1199 24V75H1Z"/>
    </clipPath>
  </defs>
  <style>
    .flicker {{ animation: flick 6.4s steps(1) infinite; }}
    .glitch {{ animation: slide 7.1s steps(1) infinite; }}
    .scan {{ animation: sweep 5.2s linear infinite; }}
    .pulse {{ animation: pulse 3.8s ease-in-out infinite; }}
    @keyframes flick {{
      0%, 9%, 12%, 47%, 49%, 100% {{ opacity: .52; }}
      10%, 11% {{ opacity: .08; }}
      48% {{ opacity: .22; }}
    }}
    @keyframes slide {{
      0%, 91%, 100% {{ transform: translateX(0); opacity: .62; }}
      92% {{ transform: translateX(4px); opacity: .95; }}
      93% {{ transform: translateX(-3px); opacity: .4; }}
      94% {{ transform: translateX(2px); opacity: .85; }}
      95% {{ transform: translateX(0); opacity: .62; }}
    }}
    @keyframes sweep {{
      0% {{ transform: translateX(-380px); opacity: 0; }}
      12% {{ opacity: .7; }}
      70% {{ opacity: .28; }}
      100% {{ transform: translateX(1320px); opacity: 0; }}
    }}
    @keyframes pulse {{
      0%, 100% {{ opacity: .45; }}
      46% {{ opacity: 1; }}
      54% {{ opacity: .72; }}
    }}
    @media (prefers-reduced-motion: reduce) {{
      .flicker, .glitch, .scan, .pulse {{ animation: none !important; }}
    }}
  </style>

  <rect width="1200" height="76" fill="url(#panel)"/>
  <g clip-path="url(#cut)">
    <rect width="1200" height="76" fill="url(#grid)" opacity=".5"/>
    <rect class="scan" x="-380" y="0" width="380" height="76" fill="url(#scan)" opacity=".32"/>
    <rect x="0" y="0" width="1200" height="3" fill="#000000" opacity=".7"/>
    <rect x="0" y="73" width="1200" height="3" fill="#000000" opacity=".7"/>
  </g>

  <path d="M1 1H1176L1199 24V75H1Z" fill="none" stroke="#23232C"/>
  <path d="M1 32V1H32" fill="none" stroke="#7E0303" stroke-width="2"/>
  <path d="M1199 44V75H1166" fill="none" stroke="#7E0303" stroke-width="2"/>
  <path d="M1176 1H1190L1199 10V22" fill="none" stroke="#3A3A46" opacity=".8"/>
  <path d="M1184 9L1199 24" stroke="#E11D48" stroke-width="1.2" opacity=".55"/>

  <g class="pulse">
    <rect x="24" y="24" width="3" height="28" fill="#E10600" filter="url(#glow)"/>
    <path d="M19.5 38L24 33.5L28.5 38L24 42.5Z" fill="#FF2A1A"/>
  </g>

  <text x="46" y="23" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="2.6" fill="#B20A0A">SECTOR {number} // ROGUE CORE</text>
  <g class="glitch">
    <text x="47" y="57" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="27" font-weight="700" letter-spacing="2.4" fill="#C80808">{number} // {title}</text>
  </g>
  <text x="44" y="54" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="27" font-weight="700" letter-spacing="2.4" fill="#E4EBF3">{number} // {title}</text>

  <text x="1174" y="23" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="2.4" fill="#A50A0A">ACCESS // GRANTED</text>
  <text x="1174" y="41" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="2.2" fill="#5C6876">{subtitle}</text>
  <g class="flicker" fill="#C80808">
    <rect x="1150" y="48" width="2" height="7"/>
    <rect x="1154" y="48" width="1" height="7"/>
    <rect x="1158" y="48" width="3" height="7"/>
    <rect x="1164" y="48" width="1" height="7"/>
  </g>

  <path d="M26 66H1174" stroke="#1E1E26"/>
  <path d="M26 66H226" stroke="url(#redRail)" stroke-width="2"/>
  <g fill="#5C6876">
    <rect x="248" y="64" width="2" height="4"/>
    <rect x="254" y="64" width="1" height="4"/>
    <rect x="259" y="64" width="4" height="4"/>
    <rect x="267" y="64" width="1" height="4"/>
  </g>
</svg>
"""


def main() -> None:
    for number, title, subtitle in SECTIONS:
        content = TEMPLATE.format(
            number=number,
            title=escape(title),
            subtitle=escape(subtitle),
        )
        path = ASSETS / f"section-{number}.svg"
        path.write_text(content, encoding="utf-8")
        print(path.name)


if __name__ == "__main__":
    main()
