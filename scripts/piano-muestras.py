#!/usr/bin/env python3
"""Arma las muestras del piano de la app a partir de un piano grabado (SFZ con una nota cada tercera menor).

    python3 scripts/piano-muestras.py salamander /ruta/SalamanderGrandPianoV3_44.1khz16bit
    python3 scripts/piano-muestras.py kw /ruta/UprightPianoKW-SFZ+FLAC-20220221

Escribe web/herramientas/assets/piano/<nombre>/p.mp3 y f.mp3 (las notas tocadas suave y fuerte, una atrás de otra,
en mono) y muestras.json con dónde empieza cada nota. Las grabaciones originales no van al repo (pesan cientos de MB):
se bajan de https://freepats.zenvoid.org/Piano/ (ver LICENCIA.txt de cada carpeta).

Cada nota se corta a un largo según el registro (los graves suenan más) con un final suave; con eso alcanza para
el teclado de la app y el total queda en pocos MB.
"""
import json, os, subprocess, sys, tempfile
import numpy as np
import soundfile as sf

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTAS = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
SR = 44100
HUECO = 0.1          # silencio entre notas (y al principio), por si el decodificador corre unos ms el arranque
LO, HI = 24, 108     # C1 … C8: el teclado de la app

PIANOS = {
    # nombre: (archivo de cada capa, capas suave/fuerte, nota más grave y más aguda del juego)
    'salamander': {'patron': '44.1khz16bit/{n}v{v}.wav', 'capas': {'p': 6, 'f': 13},
                   'licencia': 'Salamander Grand Piano V3, de Alexander Holm (Yamaha C5). Licencia Creative Commons Atribución 3.0: https://creativecommons.org/licenses/by/3.0/\n'
                               'Fuente: https://freepats.zenvoid.org/Piano/ — acá van algunas notas en dos intensidades, en mono, recortadas y pasadas a MP3.\n'},
    'kw': {'patron': 'samples/{n}v{v}.flac', 'capas': {'p': 'L', 'f': 'H'},
           'licencia': 'Upright Piano KW, de FreePats. Dominio público (Creative Commons CC0 1.0): https://creativecommons.org/publicdomain/zero/1.0/\n'
                       'Fuente: https://freepats.zenvoid.org/Piano/ — acá van algunas notas en dos intensidades, en mono, recortadas y pasadas a MP3.\n'},
}


def nombre(m):
    inv = {v: k for k, v in NOTAS.items()}
    return inv[m % 12] + str(m // 12 - 1)


def largo(m):
    """Segundos que se guarda cada nota: los graves duran más."""
    if m < 48: return 6.0
    if m < 72: return 4.0
    if m < 84: return 2.6
    return 1.6


def bucles(origen):
    """Los puntos de loop del SFZ (el piano vertical trae notas cortas que se estiran repitiendo un pedazo)."""
    out = {}
    for f in os.listdir(origen):
        if not f.endswith('.sfz'): continue
        actual = {}
        for linea in open(os.path.join(origen, f), errors='ignore'):
            linea = linea.split('//')[0]
            for par in linea.split():
                if '=' in par:
                    k, v = par.split('=', 1)
                    actual[k] = v
                    if k == 'sample': out[os.path.basename(v.replace('\\', '/'))] = actual
            if '<region>' in linea: actual = {}
    return {k: (int(v['loop_start']), int(v['loop_end'])) for k, v in out.items() if 'loop_start' in v}


def estirar(x, lazo, total):
    """Repite el loop con un cruce suave hasta llegar al largo pedido."""
    a, b = lazo
    cruce = min(2048, (b - a) // 4)
    out = list(x[:b])
    pedazo = x[a:b]
    while len(out) < total:
        cola = np.array(out[-cruce:])
        w = np.linspace(0, 1, cruce)
        out[-cruce:] = list(cola * (1 - w) + pedazo[:cruce] * w)
        out += list(pedazo[cruce:])
    return np.array(out[:total], 'float32')


def leer(ruta, dur, lazo=None):
    x, sr = sf.read(ruta, dtype='float32', always_2d=True)
    if sr != SR: raise SystemExit(f'{ruta}: se esperaba {SR} Hz')
    x = x.mean(axis=1)
    if lazo and len(x) < int((dur + 0.5) * SR): x = estirar(x, lazo, int((dur + 0.5) * SR))
    # arranca en el golpe (hay grabaciones con un poquito de aire antes)
    umbral = np.abs(x).max() * 0.02
    i0 = max(0, int(np.argmax(np.abs(x) > umbral)) - int(0.002 * SR))
    x = x[i0:i0 + int(dur * SR)]
    if len(x) < int(dur * SR): x = np.pad(x, (0, int(dur * SR) - len(x)))
    fade = int(0.35 * SR)
    x[-fade:] *= np.linspace(1, 0, fade) ** 2
    return x


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in PIANOS: raise SystemExit(__doc__)
    cual, origen = sys.argv[1], sys.argv[2]
    cfg = PIANOS[cual]
    centros = list(range(21, 109, 3))                      # A0, C1, D#1, F#1 … C8
    centros = [m for m in centros if m >= LO - 1 and m <= HI + 1]
    destino = os.path.join(RAIZ, 'web/herramientas/assets/piano', cual)
    os.makedirs(destino, exist_ok=True)
    mapa = {'sr': SR, 'notas': [], 'capas': list(cfg['capas'].keys())}
    lazos = bucles(origen)
    pico = 0
    capas = {}
    for capa, v in cfg['capas'].items():
        partes, t = [np.zeros(int(HUECO * SR), 'float32')], HUECO
        for m in centros:
            # si a una capa le falta esa nota, se usa la vecina más cercana que sí esté (afinada después en la app no: queda igual de alto)
            ruta = os.path.join(origen, cfg['patron'].format(n=nombre(m), v=v))
            if not os.path.exists(ruta):
                otra = cfg['capas']['f' if capa == 'p' else 'p']
                ruta = os.path.join(origen, cfg['patron'].format(n=nombre(m), v=otra))
                print(f'  falta {nombre(m)} en la capa {capa}: uso la otra intensidad')
            x = leer(ruta, largo(m), lazos.get(os.path.basename(ruta)))
            pico = max(pico, float(np.abs(x).max()))
            if capa == 'p': mapa['notas'].append({'m': m, 'ini': {}, 'dur': round(len(x) / SR, 4)})
            mapa['notas'][centros.index(m)]['ini'][capa] = round(t, 4)
            partes += [x, np.zeros(int(HUECO * SR), 'float32')]
            t += len(x) / SR + HUECO
        capas[capa] = np.concatenate(partes)
    ganancia = 0.89 / pico                                 # misma ganancia para las dos capas: lo suave sigue siendo suave
    for capa, x in capas.items():
        with tempfile.NamedTemporaryFile(suffix='.wav') as w:
            sf.write(w.name, x * ganancia, SR, subtype='PCM_16')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w.name, '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '4',
                            os.path.join(destino, capa + '.mp3')], check=True)
    with open(os.path.join(destino, 'muestras.json'), 'w') as f: json.dump(mapa, f, separators=(',', ':'))
    with open(os.path.join(destino, 'LICENCIA.txt'), 'w') as f: f.write(cfg['licencia'])
    tam = sum(os.path.getsize(os.path.join(destino, c + '.mp3')) for c in capas)
    print(f'{cual}: {len(centros)} notas × {len(capas)} capas, {tam / 1e6:.1f} MB')


if __name__ == '__main__':
    main()
