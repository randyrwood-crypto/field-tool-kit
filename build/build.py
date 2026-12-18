#!/usr/bin/env python3
"""Assemble the single-page app. Writes public/index.html (server mode) and, with --demo DIR, a demo copy for the Claude preview."""
import os, sys, shutil, hashlib, json
R = os.path.dirname(os.path.abspath(__file__)); S = os.path.join(R, 'src'); ROOT = os.path.dirname(R)
rd = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
def assemble(mode):
    h = rd(S, 'src.html')
    parts = {'/*PERMS*/': rd(ROOT, 'shared', 'perms.js'), '/*CALC*/': rd(ROOT, 'shared', 'calc.js'), '/*OPS*/': rd(ROOT, 'shared', 'ops.js'), '/*SHELL*/': rd(S, 'offline.js') + '\n' + rd(S, 'shell.js') + '\n' + rd(S, 'opsui.js'),
             '/*TICKET*/': rd(S, 'ticket.js'), '/*OUTPUT*/': rd(S, 'output.js') + '\n' + rd(S, 'xlsxout.js'),
             '/*BHA*/': rd(S, 'bha.js').replace('/*TOOLS*/', rd(S, 'tools.json').strip()) + '\n' + rd(S, 'dl.js'), '/*TC*/': rd(S, 'tc.json').strip()}
    for k, v in parts.items():
        assert h.count(k) == 1, k
        h = h.replace(k, v)
    h = h.replace('/*YJLOGO*/', 'data:image/png;base64,' + __import__('base64').b64encode(open(os.path.join(ROOT, 'public', 'icons', 'yj-logo.png'), 'rb').read()).decode())
    h = h.replace('<script>\n', f"<script>window.YJ_MODE = '{mode}';</script>\n<script>\n", 1)
    return h
PUB = os.path.join(ROOT, 'public')
html = assemble('server')
open(os.path.join(PUB, 'index.html'), 'w', encoding='utf-8').write(html)
# service worker: lists every file the app needs offline; its version changes whenever any of them does
files = ['index.html', 'manifest.webmanifest', 'download.html']
for sub in ('lib', 'tools', 'fonts', 'icons'):
    files += sorted(f'{sub}/{f}' for f in os.listdir(os.path.join(PUB, sub)) if not f.endswith('.txt'))
h = hashlib.sha256()
for f in files: h.update(f.encode()); h.update(open(os.path.join(PUB, f), 'rb').read())
sw = rd(R, 'sw.template.js').replace('__VERSION__', h.hexdigest()[:12]).replace('__FILES__', json.dumps(files))
open(os.path.join(PUB, 'sw.js'), 'w', encoding='utf-8').write(sw)
if '--demo' in sys.argv:
    d = sys.argv[sys.argv.index('--demo') + 1]; os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w', encoding='utf-8').write(assemble('demo'))
    for sub in ('lib', 'tools', 'fonts', 'icons'):
        shutil.copytree(os.path.join(ROOT, 'public', sub), os.path.join(d, sub), dirs_exist_ok=True)
print('built')
