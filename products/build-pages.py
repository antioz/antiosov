#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Короткие адреса продуктов: products/<slug>/index.html — копия products/p/index.html с OG-тегами, JSON-LD и статическим HTML.

Telegram, поисковики и ИИ-краулеры не всегда выполняют JS, поэтому мета-теги, Schema.org (Product/Book/Event)
и базовый контент карточки (фото, H1, цена, описание) запекаются в статический HTML. После загрузки JS подменяет
#root на интерактивную форму. Запуск после добавления/переименования товара: python3 products/build-pages.py.
"""
import html
import json
import re
import urllib.request
from pathlib import Path

API = 'https://functions.yandexcloud.net/d4eh4qtc4a7fria6mgmt'
HERE = Path(__file__).resolve().parent
RESERVED = {'p', 'order', 'og', 'vendor', 'obnimemsya-6be75605', 'stihi-12-12'}
OG_RE = re.compile(r'  <title>.*?</title>\n(?:  <meta (?:property="og:|name="twitter:)[^\n]*\n)*', re.S)
ROOT_RE = re.compile(r'<div id="root">.*?</div>', re.S)


def clean_md(md):
    text = re.sub(r'~~([^~\n]+)~~', r'\1', md or '')
    text = re.sub(r'[*_#`>\[\]]', '', text)
    return re.sub(r'\s+', ' ', text).strip()


def meta_description(md, title, limit=160):
    text = clean_md(md)
    if not text:
        return f'{title} — Дмитрий Антиосов.'
    m = re.match(r'(.+?[.!?])(\s|$)', text)
    first = m.group(1) if m else text
    s = first if len(first) >= 45 else text
    if len(s) <= limit:
        return s
    cut = s[:limit - 1].rsplit(' ', 1)[0].rstrip(' ,;:-—')
    return (cut or s[:limit - 1].rstrip()) + '…'


def md_to_html(md):
    blocks = []
    for raw in re.split(r'\n{2,}', (md or '').strip()):
        raw = raw.strip()
        if not raw:
            continue
        esc = html.escape(raw).replace('\n', '<br>')
        esc = re.sub(r'(https?://[^\s<]+)', r'<a href="\1" target="_blank" rel="noopener">\1</a>', esc)
        blocks.append(f'<p>{esc}</p>')
    return ''.join(blocks)


def rub(price):
    return f'{int(price):,}'.replace(',', '\u202f') + '\u202f₽'


def build_json_ld(p, url, desc, imgs):
    kind = p.get('kind')
    person = {'@type': 'Person', '@id': 'https://antiosov.ru/#person', 'name': 'Дмитрий Антиосов', 'url': 'https://antiosov.ru/'}
    offer = {
        '@type': 'Offer',
        'url': url,
        'priceCurrency': 'RUB',
        'price': p.get('price', 0),
        'seller': person,
    }
    if kind == 'event':
        offer['availability'] = 'https://schema.org/InStock' if p.get('sales_open') and (p.get('left') or 0) > 0 else 'https://schema.org/SoldOut'
        data = {
            '@context': 'https://schema.org',
            '@type': 'Event',
            'name': p['title'],
            'description': desc,
            'image': imgs,
            'url': url,
            'performer': person,
            'organizer': person,
            'offers': offer,
        }
        if p.get('event_at'):
            data['startDate'] = p['event_at']
        if p.get('venue'):
            data['location'] = {'@type': 'Place', 'name': p['venue'], 'address': p['venue']}
    elif kind == 'book':
        offer['availability'] = 'https://schema.org/PreOrder' if p.get('preorder_allowed') else 'https://schema.org/InStock'
        data = {
            '@context': 'https://schema.org',
            '@type': 'Book',
            'name': p['title'],
            'description': desc,
            'image': imgs,
            'url': url,
            'inLanguage': 'ru',
            'author': person,
            'offers': offer,
        }
    else:
        offer['availability'] = 'https://schema.org/InStock'
        data = {
            '@context': 'https://schema.org',
            '@type': 'Product',
            'name': p['title'],
            'description': desc,
            'image': imgs,
            'url': url,
            'brand': person,
            'offers': offer,
        }
    return json.dumps(data, ensure_ascii=False, indent=2)


def build_static_root(p, imgs):
    t = html.escape(p['title'])
    img_html = f'<div class="gallery"><img src="{html.escape(imgs[0])}" alt="{t}" /></div>' if imgs else ''
    extra = ''
    if p.get('kind') == 'event':
        if p.get('event_at'):
            extra += f'<p class="ev"><b>когда</b>{html.escape(str(p["event_at"]))}</p>'
        if p.get('venue'):
            extra += f'<p class="ev"><b>где</b>{html.escape(p["venue"])}</p>'
    price_html = f'<div class="price">{rub(p["price"])}</div>' if p.get('price') is not None else ''
    desc_html = md_to_html(p.get('description_md'))
    return (
        f'<div id="root"><div class="product">{img_html}'
        f'<div><h1>{t}</h1>{extra}{price_html}<div class="desc">{desc_html}</div>'
        f'<p class="meta">загружаю форму заказа…</p></div></div></div>'
    )


def main():
    with urllib.request.urlopen(f'{API}?a=catalog&kind=digital', timeout=30) as r:
        products = json.load(r)['products']
    tpl = (HERE / 'p' / 'index.html').read_text(encoding='utf-8')
    assert OG_RE.search(tpl), 'в products/p/index.html нет блока <title> + og-тегов'
    assert ROOT_RE.search(tpl), 'в products/p/index.html нет <div id="root">'
    for p in products:
        slug = p['id']
        if slug in RESERVED:
            print(f'пропуск {slug}: имя занято служебной папкой')
            continue
        with urllib.request.urlopen(f'{API}?a=product&s={slug}', timeout=30) as r:
            p = json.load(r)['product']
        desc_plain = meta_description(p.get('description_md'), p['title'])
        t, d = html.escape(p['title']), html.escape(desc_plain)
        imgs = p.get('image_urls') or ['https://antiosov.ru/assets/og-words.png']
        img = html.escape(imgs[0])
        url = f'https://antiosov.ru/products/{slug}/'
        ld = build_json_ld(p, url, desc_plain, imgs)
        head = (f'  <title>{t} — Дмитрий Антиосов</title>\n'
                f'  <meta name="description" content="{d}" />\n'
                f'  <meta name="robots" content="index, follow" />\n'
                f'  <link rel="canonical" href="{url}" />\n'
                f'  <meta property="og:type" content="website" />\n'
                f'  <meta property="og:url" content="{url}" />\n'
                f'  <meta property="og:title" content="{t}" />\n'
                f'  <meta property="og:description" content="{d}" />\n'
                f'  <meta property="og:image" content="{img}" />\n'
                f'  <meta property="og:locale" content="ru_RU" />\n'
                f'  <meta property="og:site_name" content="Антиосов" />\n'
                f'  <meta name="twitter:card" content="summary_large_image" />\n'
                f'  <script type="application/ld+json">\n{ld}\n  </script>\n')
        page = OG_RE.sub(lambda _: head, tpl, count=1)
        page = page.replace('  <meta name="robots" content="noindex" />\n', '')
        page = ROOT_RE.sub(lambda _: build_static_root(p, imgs), page, count=1)
        out = HERE / slug / 'index.html'
        out.parent.mkdir(exist_ok=True)
        out.write_text(page, encoding='utf-8')
        print(f'{out.relative_to(HERE.parent)}: {p["title"]}')


if __name__ == '__main__':
    main()
