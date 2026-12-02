#!/usr/bin/env python3
"""Export the row-free atlas as a self-contained, visibly marked offline preview.
Production assets remain external and strict-CSP compatible. No live data reads.
"""
import argparse
import base64
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True);parser.add_argument('--overwrite',action='store_true')
    args=parser.parse_args()
    if args.out.exists() and not args.overwrite:raise SystemExit('Output exists; choose another path or explicitly allow overwrite')
    folder=ROOT/'src/research'
    html=(folder/'atlas.html').read_text();css=(folder/'atlas.css').read_text();js=(folder/'atlas-client.js').read_text()
    font_path='/fonts/v16-Dxxo8j6PP2D_kU2muijlGMWWMmk.woff2'
    css=css.replace(font_path,'data:font/woff2;base64,'+base64.b64encode((ROOT/('public'+font_path)).read_bytes()).decode())
    schema=json.dumps(json.loads((folder/'schema-snapshot.json').read_text()),ensure_ascii=False,separators=(',',':'))
    needle="fetch('/research/database-atlas/schema.json',{credentials:'omit',cache:'no-cache'})"
    if js.count(needle)!=1:raise SystemExit('Snapshot loader changed; review the offline exporter rather than falling back to live queries')
    js=js.replace(needle,'Promise.resolve({ok:true,json:async()=>('+schema+')})')
    html=html.replace('<link rel="stylesheet" href="/research/database-atlas/atlas.css">','<style>'+css+'</style>')
    html=html.replace('<script defer src="/research/database-atlas/atlas.js"></script>','')
    html=html.replace('href="/research/database-atlas/schema.json"','href="data:application/json;base64,'+base64.b64encode(schema.encode()).decode()+'"')
    html=html.replace('</body>','<script>'+js.replace('</script','<\\/script')+'</script></body>')
    html=html.replace('<main id="main" tabindex="-1">','<main id="main" tabindex="-1"><p class="notice">پیش‌نمایش آفلاینِ نسخهٔ در دست آماده‌سازی — هنوز در سایت اصلی منتشر نشده است. / Offline candidate preview — not deployed.</p>')
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(html)
    print('Self-contained row-free candidate preview saved; no production page or database changed.')


if __name__=='__main__':main()
