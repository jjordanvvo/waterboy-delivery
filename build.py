"""Builds the public pages from src/ so every page shares one header, footer,
head and price list.

    python build.py

Page sources live in src/pages/<name>.html. Each starts with a JSON block
in an HTML comment (title, desc, path, robots, nav, schema, scripts...).
Tokens inside pages and partials:
    {{i:truck}}              inline icon from src/icons/truck.svg
    {{$water.ro5.price}}     price from prices.js, wrapped so the browser
                             re-syncs it from prices.js at runtime
    {{$$water.ro5.price}}    same price as plain text (meta tags, schema)
    {{store.phone}}          any store field from prices.js
Outputs <name>.html in the repo root, plus sitemap.xml, robots.txt,
llms.txt and pricing.md.
"""
import json, re, subprocess, pathlib, datetime

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / 'src'
SITE = 'https://www.elkgrovewaterboy.com'
WB = json.loads(subprocess.check_output(
    ['node', '-e', "process.stdout.write(JSON.stringify(require('./prices.js')))"], cwd=ROOT))
ICONS = {p.stem: p.read_text(encoding='utf-8').strip() for p in (SRC / 'icons').glob('*.svg')}


def money(n):
    return '$' + format(float(n), '.2f') if float(n) % 1 else '$' + str(int(float(n)))


def money2(n):
    return '$' + format(float(n), '.2f')


def lookup(path):
    cur = WB
    for k in path.split('.'):
        cur = cur[int(k)] if isinstance(cur, list) else cur[k]
    return cur


def render(text):
    text = re.sub(r'\{\{part:([a-z0-9-]+)\}\}', lambda m: PART[m.group(1)], text)
    # Rebrand rule: no decorative icons. Only real controls keep a glyph.
    KEEP = {'minus', 'plus', 'x'}
    text = re.sub(r'\{\{i:([a-z0-9-]+)\}\}',
                  lambda m: ('<span class="ico" aria-hidden="true">' + ICONS[m.group(1)] + '</span>') if m.group(1) in KEEP else '', text)
    def price(m, wrap):
        v = lookup(m.group(1))
        fmt = money2(v) if ('.price' in m.group(1) or 'tiers' in m.group(1) or 'lostFee' in m.group(1)) else money(v)
        return f'<span data-price="{m.group(1)}">{fmt}</span>' if wrap else fmt
    text = re.sub(r'\{\{#([a-zA-Z0-9_.]+)\}\}', lambda m: format(float(lookup(m.group(1))), '.2f'), text)
    text = re.sub(r'\{\{#([a-zA-Z0-9_.]+)\}\}', lambda m: format(float(lookup(m.group(1))), '.2f'), text)
    text = re.sub(r'\{\{\$\$([a-zA-Z0-9_.]+)\}\}', lambda m: price(m, False), text)
    text = re.sub(r'\{\{\$([a-zA-Z0-9_.]+)\}\}', lambda m: price(m, True), text)
    text = re.sub(r'\{\{store\.([a-zA-Z]+)\}\}', lambda m: str(WB['store'][m.group(1)]), text)
    return text


PART = {p.stem: p.read_text(encoding='utf-8') for p in (SRC / 'partials').glob('*.html')}
NAV = [('pricing', '/pricing', 'Pricing'), ('services', '/#services', 'Services'),
       ('area', '/delivery-areas', 'Delivery area'), ('faq', '/faq" data-chat="1', 'Questions')]

LOCAL_BUSINESS = {
    "@context": "https://schema.org", "@type": "LocalBusiness", "@id": SITE + "/#business",
    "name": "Waterboy", "url": SITE + "/", "telephone": "+1-916-753-3866",
    "image": SITE + "/img/og.jpg", "logo": SITE + "/img/logo-drop-512.webp",
    "description": "5-gallon and 3-gallon RO, alkaline and hydrogen water delivered in Elk Grove, CA and nearby south Sacramento, Mon to Sat. Brio dispensers to buy or rent.",
    "address": {"@type": "PostalAddress", "streetAddress": WB['store']['street'], "addressLocality": "Elk Grove",
                "addressRegion": "CA", "postalCode": "95758", "addressCountry": "US"},
    "geo": {"@type": "GeoCoordinates", "latitude": WB['store']['lat'], "longitude": WB['store']['lng']},
    "openingHoursSpecification": [{"@type": "OpeningHoursSpecification",
                                   "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
                                   "opens": "08:00", "closes": "18:00"}],
    "areaServed": {"@type": "GeoCircle", "geoMidpoint": {"@type": "GeoCoordinates", "latitude": WB['store']['lat'],
                   "longitude": WB['store']['lng']}, "geoRadius": "14484"},
    "priceRange": "$",
}



import hashlib
def version_assets(html):
    """Stamp /assets/* and /prices.js with a content hash so browsers never run stale files."""
    def stamp(m):
        path = m.group(2)
        f = ROOT / path.lstrip('/')
        if not f.exists():
            return m.group(0)
        h = hashlib.sha1(f.read_bytes()).hexdigest()[:8]
        return m.group(1) + path + '?v=' + h + '"'
    return re.sub(r'((?:src|href)=")(/(?:assets/[^"?]+|prices\.js))"', stamp, html)

def build_page(src):
    raw = src.read_text(encoding='utf-8')
    m = re.match(r'\s*<!--(.*?)-->\s*', raw, re.S)
    meta = json.loads(m.group(1))
    body = raw[m.end():]
    nav_html = ''.join(
        f'<a href="{href}"{" aria-current=page" if meta.get("nav") == key else ""}>{label}</a>' for key, href, label in NAV)
    schema = [LOCAL_BUSINESS] + meta.get('schema', [])
    schema_html = ''.join('<script type="application/ld+json">' + json.dumps(s, ensure_ascii=False) + '</script>' for s in schema)
    scripts = ''.join(f'<script src="{s}" defer></script>' for s in meta.get('scripts', []))
    head = PART['head']
    rep = {
        'TITLE': meta['title'], 'DESC': meta['desc'], 'CANON': SITE + meta['path'],
        'ROBOTS': meta.get('robots', 'index,follow'), 'SCHEMA': schema_html, 'EXTRAHEAD': meta.get('head', ''),
        'OGIMG': SITE + meta.get('og', '/img/og.jpg'),
    }
    for k, v in rep.items():
        head = head.replace('%' + k + '%', v)
    header = PART['lander-header'] if meta.get('lander') else PART['header'].replace('%NAV%', nav_html)
    footer = PART['lander-footer'] if meta.get('lander') else PART['footer']
    sbar = PART['sbar'] if meta.get('sbar') else ''
    html = (head + f'<body class="{meta.get("body", "")}">' + header + '<main id="main">' + body + '</main>'
            + footer + sbar + PART['drawer'] * (not meta.get('lander')) +
            '<script src="https://unpkg.com/lenis@1.1.13/dist/lenis.min.js" defer></script><script src="/assets/config.js" defer></script><script src="/prices.js" defer></script><script src="/assets/wb.js" defer></script>' + scripts +
            '</body></html>\n')
    out = ROOT / (src.stem + '.html')
    out.write_text(version_assets(render(html)), encoding='utf-8')
    return meta


def main():
    metas = [build_page(p) for p in sorted((SRC / 'pages').glob('*.html'))]
    today = datetime.date.today().isoformat()
    urls = [m for m in metas if 'noindex' not in m.get('robots', '')]
    (ROOT / 'sitemap.xml').write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        ''.join(f'  <url><loc>{SITE}{m["path"]}</loc><lastmod>{today}</lastmod></url>\n' for m in urls) +
        '</urlset>\n', encoding='utf-8')
    (ROOT / 'robots.txt').write_text(
        'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ' + SITE + '/sitemap.xml\n', encoding='utf-8')
    w, d, s = WB['water'], WB['dispensers'], WB['store']
    tiers = WB['delivery']['tiers']
    price_lines = '\n'.join(f'- {v["name"]}: {money2(v["price"])} per {v["per"]}' + ('' if v['subscribe'] else ' (one-time orders only)') for v in w.values())
    disp_lines = '\n'.join(f'- {v["name"]}: buy {money(v["buy"])}, or rent {money(v["rent"])}/month (delivery and setup included)' for v in d.values())
    fee_lines = '\n'.join(f'- Up to {t[0]} mile{"s" if t[0] > 1 else ""}: {money2(t[1])}' for t in tiers)
    lost = WB['bottles']['lostFee']
    pricing_md = f"""# Waterboy prices (Elk Grove, CA)

Updated {today}. Source of truth: {SITE}/pricing

## Water
{price_lines}

## Recurring delivery
Every week, every 2 weeks or every 4 weeks. Same bottle price, billed per delivery. Cancel or change online any time.

## Delivery fee (per delivery, by straight-line distance from {s['street']}, Elk Grove)
{fee_lines}
- Beyond {WB['delivery']['maxMiles']} miles: not served online; call {s['phone']}.
- First one-time order: delivery fee waived.

## Dispensers
{disp_lines}

## Bottles
First order includes the bottles. Leave your empties out and we swap them on the next delivery. No deposit. Bottles not returned within {WB['bottles']['lostAfterDays']} days: {money2(lost['5'])} per 5-gallon, {money2(lost['3'])} per 3-gallon.

## Hours
Delivery {s['hours']}. Same-day orders until 2 PM. Closed Sunday.
"""
    (ROOT / 'pricing.md').write_text(pricing_md, encoding='utf-8')
    llms = f"""# Waterboy

> Local 5-gallon and 3-gallon water delivery in Elk Grove, CA and nearby south Sacramento (within 9 miles of {s['street']}). Reverse osmosis (RO), alkaline and hydrogen water. One-time or every 1, 2 or 4 weeks. Brio water dispensers to buy or rent. Owner: Tallen Cornejo. Phone {s['phone']}. {s['hours']}.

## Key pages
- [Pricing]({SITE}/pricing): every price on one page
- [Order]({SITE}/order): online checkout
- [Delivery area]({SITE}/delivery-areas): 9-mile radius, fee by distance
- [Dispensers]({SITE}/dispensers): buy or rent
- [Free in-home water test]({SITE}/water-test)
- [FAQ]({SITE}/faq)
- [Prices as plain text]({SITE}/pricing.md)
"""
    (ROOT / 'llms.txt').write_text(llms, encoding='utf-8')
    print('built', len(metas), 'pages')


if __name__ == '__main__':
    main()
