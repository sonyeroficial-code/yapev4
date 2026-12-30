#!/usr/bin/env python3
"""Recupera recursos PUBLICOS del frontend XPRESS, sin backend, API ni BD.
Ejecutar dentro de la carpeta XPRESS_LOCAL_COMPLETA: python RECUPERAR_RECURSOS.py
"""
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError
from zipfile import ZipFile, ZIP_DEFLATED
import sys, os, shutil, tempfile, time

ROOT = Path(__file__).resolve().parent
MAIN = ROOT / 'main-LWD6VYTJ-PLIN-V54.js'
CHUNK = ROOT / 'chunk-CE5ERHJW.js'
CLOUD = 'https://res.cloudinary.com/dxn4w2nxq/image/upload/'
CDN_TUTOR = 'https://cdn.jsdelivr.net/gh/xyz003obed-png/resources@main/'
RAW_TUTOR = 'https://raw.githubusercontent.com/xyz003obed-png/resources/main/'
CDN_RES = 'https://cdn.jsdelivr.net/gh/arcdn-network/resource@main/'
RAW_RES = 'https://raw.githubusercontent.com/arcdn-network/resource/main/'
BANK_IMAGES = ['interbank_wrdgas.webp','bbva_bkoghv.webp','bcp_rtkad0.webp','izipay_so0fd1.webp']
TUTOR_IMAGES = [f'{p}_{n}.webp' for p in ('android','iphone') for n in (1,2,3)]
AUDIO = ['yape.mp3', 'plin.mp3', 'notificacion.mp3']

# Solo rutas publicas exactas referenciadas por el frontend. Nunca se descarga API ni BD.
FALLBACK_FLAG = ROOT / 'ORIGINALES_PENDIENTES_NOTIFICACIONES.txt'
FALLBACKS = set(x.strip() for x in FALLBACK_FLAG.read_text().splitlines() if x.strip()) if FALLBACK_FLAG.exists() else set()
JOBS = []
for name in BANK_IMAGES:
    JOBS.append(('NOTIFICACIONES', 'assets/notificaciones/' + name, [CLOUD + 'v1769139916/' + name, CLOUD + name], 'webp'))
for name in TUTOR_IMAGES:
    JOBS.append(('TUTORIALES', 'tutorial/' + name, [CDN_TUTOR + 'tutorial/' + name, RAW_TUTOR + 'tutorial/' + name], 'webp'))
for name in AUDIO:
    JOBS.append(('SONIDOS', 'audio/' + name, [CDN_RES + 'audio/' + name, RAW_RES + 'audio/' + name], 'mp3'))
JOBS.append(('ANIMACIONES', 'bundle.gz', [CDN_RES + 'bundle.gz', RAW_RES + 'bundle.gz'], 'gz'))


def valid(content, fmt):
    if len(content) < 100 or len(content) > 25_000_000: return False
    if fmt == 'webp': return content[:4] == b'RIFF' and content[8:12] == b'WEBP'
    if fmt == 'gz': return content[:2] == b'\x1f\x8b'
    if fmt == 'mp3': return content[:3] == b'ID3' or (content[0] == 255 and (content[1] & 224) == 224)
    return False


def fetch(url, fmt):
    r = Request(url, headers={'User-Agent': 'Mozilla/5.0 (XPRESS local resources recovery)', 'Accept': '*/*'})
    with urlopen(r, timeout=24) as response:
        data = response.read(25_000_001)
    if not valid(data,fmt):
        raise ValueError('respuesta sin formato %s (bytes=%s)' % (fmt,len(data)))
    return data


def replace_once(path, before, after):
    if not path.is_file():
        print('  AVISO: falta el codigo:', path.name)
        return False
    content = path.read_text(encoding='utf-8')
    if before not in content:
        if after in content: return True
        print('  AVISO: no aparece referencia a corregir en',path.name)
        return False
    result = content.replace(before, after, 1)
    temp = path.with_name(path.name + '.nuevo')
    temp.write_text(result, encoding='utf-8')
    os.replace(temp, path)
    return True


def run():
    if not MAIN.exists() or not CHUNK.exists():
        print('ERROR: este script debe estar al lado de index.html y main-LWD6VYTJ-PLIN-V54.js en XPRESS_LOCAL_COMPLETA.')
        return 1
    print('\nRECUPERACION DE RECURSOS ORIGINALES XPRESS')
    print('Fuente: la web original y sus repositorios/CDN publicos.')
    print('No requiere contraseña, API ni base de datos.\n')
    ok, failed = [], []
    for group, relative, urls, fmt in JOBS:
        dest = ROOT / relative
        dest.parent.mkdir(parents=True,exist_ok=True)
        if dest.is_file() and valid(dest.read_bytes(),fmt) and relative not in FALLBACKS:
            print('YA EXISTE:', relative)
            ok.append(relative);continue
        error = None
        for url in urls:
            try:
                raw = fetch(url, fmt)
                tmp = dest.with_name(dest.name + '.descarga')
                tmp.write_bytes(raw)
                os.replace(tmp, dest)
                ok.append(relative)
                FALLBACKS.discard(relative)
                print('RECUPERADO:',relative,'(%d KB)'%round(len(raw)/1024))
                break
            except Exception as e:
                error = type(e).__name__ + ': ' + str(e)[:100]
        else:
            failed.append((relative,error or 'No disponible'))
            print('PENDIENTE:',relative,'-',error)

    if FALLBACK_FLAG.exists():
        FALLBACK_FLAG.write_text('\n'.join(sorted(FALLBACKS)) + ('\n' if FALLBACKS else ''), encoding='utf-8')

    # No alterar referencias si faltan archivos del grupo: conserva el estado previo.
    if all((ROOT/'assets/notificaciones'/n).is_file() for n in BANK_IMAGES):
        replace_once(MAIN,
            'IMAGE_BASE="https://res.cloudinary.com/dxn4w2nxq/image/upload/v1769139916/"',
            'IMAGE_BASE="/assets/notificaciones/"')
        print('RUTAS: las cinco imagenes de notificaciones ahora se cargan localmente.')
    if all((ROOT/'tutorial'/n).is_file() for n in TUTOR_IMAGES):
        replace_once(MAIN,
            'var wt="https://cdn.jsdelivr.net/gh/xyz003obed-png/resources@main/"',
            'var wt="/"')
        print('RUTAS: los seis tutoriales ahora se cargan localmente.')
    if (ROOT/'bundle.gz').is_file():
        replace_once(CHUNK, 'Br=`${Ye}/bundle.gz`','Br="/bundle.gz"')
    for var, name in [('yape','yape.mp3'),('plin','plin.mp3'),('other','notificacion.mp3')]:
        if (ROOT/'audio'/name).is_file():
            replace_once(CHUNK, f'{var}:`${{Ye}}/audio/{name}`', f'{var}:"/audio/{name}"')

    lines = [
        'INFORME DE RECUPERACION EN TERMUX',
        f'Carpeta: {ROOT}',
        f'Recuperados / encontrados: {len(ok)} de {len(JOBS)}',
        '\nDISPONIBLES:', *ok, '\nPENDIENTES:',
        *(n+': '+reason for n,reason in failed),
        '\nLa app local sigue SIN API ni base de datos. No se alteraron pantallas ni estilos.'
    ]
    (ROOT/'RESULTADO_RECUPERACION.txt').write_text('\n'.join(lines)+'\n', encoding='utf-8')
    # Exportar una copia completa con los archivos descargados.
    out = ROOT.parent / 'XPRESS_LOCAL_CON_RECURSOS_RECUPERADOS.zip'
    with ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=6) as z:
        for p in ROOT.rglob('*'):
            if p.is_file() and not p.name.endswith(('.descarga','.pyc')):
                z.write(p, p.relative_to(ROOT.parent).as_posix())
    print('\nRESULTADO:',len(ok),'de',len(JOBS),'recursos presentes')
    print('ZIP CREADO:',out)
    print('INFORME:',ROOT/'RESULTADO_RECUPERACION.txt')
    if failed:
        print('\nNo fue posible obtener algunos recursos originales: revisa el informe.')
    return 0

if __name__ == '__main__':
    sys.exit(run())
