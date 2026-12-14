"""Bundle a file://-safe client and provider downloads. Python standard library only."""
import base64
import io
import json
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent


def zipped(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name, body in files.items():
            z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), body, compress_type=zipfile.ZIP_DEFLATED)
    return buf.getvalue()


def prepare():
    read = lambda f: (ROOT / f).read_text(encoding="utf-8")
    core = read('profiles/research.md')
    channels = json.loads(read('profiles/channels.json'))
    head = ('---\nname: nametag-research\ndescription: Prepare a source-linked Korean business and brand '
            'research JSON for NAME TAG Studio. Use for startup research, brand interviews, '
            'market sizing assumptions or incremental research handoff.\n---\n\n')
    downloads = {}
    out = ROOT / 'releases'
    out.mkdir(exist_ok=True)
    for provider, note in channels.items():
        prompt = note + '\n\n' + core
        if provider == "Gemini":
            content = prompt.encode('utf-8')
            name = "Gemini-Gem.txt"
        elif provider == "ChatGPT":
            manifest = {"name": "nametag-research", "version": "1.0.0",
                        "description": "Prepare traceable brand research for NAME TAG Studio."}
            name = 'ChatGPT-plugin.zip'
            content = zipped({'plugin.json': json.dumps(manifest, indent=2),
                              'skills/nametag-research/SKILL.md': head + prompt})
        else:
            name = provider + '-skill.zip'
            content = zipped({'nametag-research/SKILL.md': head + prompt})
        (out / name).write_bytes(content)
        downloads[provider] = {'note': note, 'name': name, 'data': base64.b64encode(content).decode()}
    data = {'core': core, 'channels': downloads, 'demo': json.loads(read('examples/dasidam.json'))}
    html = read("web/shell.html")
    for name in ['style.css', 'print.css', 'core.js', 'report.js', 'app.js']:
        html = html.replace('<!-- ' + name + ' -->', read('web/' + name))
    html = html.replace('/* payload */', json.dumps(data, ensure_ascii=False).replace('<',r'\u003c'))
    assert '<!-- ' not in html
    (ROOT/'NAME_TAG.html').write_bytes(html.encode('utf-8'))

    # Include only runtime files, handoffs and examples. Never package local settings or project data.
    files=['START.md','NAME_TAG.html','start.py','requirements.txt','web/core.js','web/print.css',
           'web/report.js','studio/__init__.py','studio/assist.py','studio/publish.py','studio/sources.py',
           'examples/dasidam.json','examples/student.json','schema/research.schema.json']
    files.extend('releases/'+x['name'] for x in downloads.values())
    (out/'NAME_TAG-Studio.zip').write_bytes(zipped({'NAME_TAG-Studio/'+n:(ROOT/n).read_bytes() for n in files}))


if __name__ == '__main__':
    prepare()
