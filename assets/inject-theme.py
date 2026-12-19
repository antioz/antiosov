#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Идемпотентное внедрение тёмной темы в контентные страницы antiosov.ru.
Вставляет blocking-snippet + <link theme.css> после viewport, <script theme.js> перед consent.js/</head>,
и атрибут data-page в <html>. Только 16 контентных страниц. Запуск: python3 assets/inject-theme.py [--check]
"""
import re, sys, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

PAGES = {
    'index.html': 'home',
    'about/index.html': 'about',
    'texts/index.html': 'texts',
    'texts/stihi/index.html': 'stihi',
    'texts/stihi/all/index.html': 'stihi-all',
    'texts/muzhichki/index.html': 'muzhichki',
    'texts/vsd/index.html': 'vsd',
    'texts/vsd/full/index.html': 'vsd-full',
    'nonfiction/index.html': 'nonfiction',
    'nonfiction/firma-maslou/index.html': 'firma-maslou',
    'nonfiction/ptsr-obshchestvo/index.html': 'ptsr',
    'nonfiction/cheetaht/index.html': 'cheetaht',
    'nonfiction/lyubit-pisat/index.html': 'lyubit-pisat',
    'nonfiction/jeblosnos/index.html': 'jeblosnos',
    'nonfiction/kuda-my-idem/index.html': 'kuda',
    'nonfiction/text/index.html': 'nf-text',
}

SNIPPET = ('<script>(function(){var d=document.documentElement,t;try{t=localStorage.getItem(\'theme\')||\'light\';}'
           'catch(e){t=\'light\';}d.setAttribute(\'data-theme\',t);})();</script>')
LINK = '<link rel="stylesheet" href="/assets/theme.css">'
SCRIPT = '<script src="/assets/theme.js" defer></script>'

CHECK = '--check' in sys.argv


def inject(path, slug):
    s = open(path, encoding='utf-8').read()
    if 'assets/theme.js' in s:
        return 'skip'
    orig = s
    # data-page в <html>
    s = re.sub(r'<html\b', '<html data-page="%s"' % slug, s, count=1)
    # snippet + link после viewport
    m = re.search(r'<meta[^>]*name="viewport"[^>]*>', s)
    if not m:
        raise RuntimeError('no viewport meta: ' + path)
    ins = m.end()
    s = s[:ins] + '\n  ' + SNIPPET + '\n  ' + LINK + s[ins:]
    # script перед consent.js, иначе перед </head>
    c = re.search(r'[ \t]*<script src="/assets/consent\.js" defer></script>', s)
    if c:
        s = s[:c.start()] + '  ' + SCRIPT + '\n' + s[c.start():]
    else:
        s = s.replace('</head>', '  ' + SCRIPT + '\n</head>', 1)
    if not CHECK:
        open(path, 'w', encoding='utf-8').write(s)
    return 'inject'


def main():
    counts = {'inject': 0, 'skip': 0}
    for rel, slug in PAGES.items():
        path = os.path.join(ROOT, rel)
        if not os.path.exists(path):
            print('MISSING', rel); continue
        r = inject(path, slug)
        counts[r] += 1
        print(('CHECK ' if CHECK else '') + r.upper(), rel)
    print('---', counts, '(check)' if CHECK else '')


if __name__ == '__main__':
    main()
