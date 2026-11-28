"""雙人回說話者的聲紋比對（唯讀，不寫回 content/）。

    scratch/voice-venv/Scripts/python scripts/voice-speakers.py 16 13
      → 用第 13 回（個人回，全是福嶋）當主持人範本，判斷第 16 回每一列是誰，
        結果寫到 scratch/voice-ep16.json，並印出跟現有標籤不同的列。

音訊要先放在 scratch/audio/<影片ID>.wav（16 kHz 單聲道）：
    yt-dlp -f bestaudio -x --audio-format wav --postprocessor-args "ffmpeg:-ac 1 -ar 16000" -o "scratch/audio/%(id)s.%(ext)s" <網址>

做法：每列取「本列開頭到下一列開頭」的聲音（最長 8 秒），用 SpeechBrain ECAPA 算聲紋，
把整集分兩群（2-means，餘弦），跟個人回範本比較像的那群是主持人。
margin = 跟主持人群心的相似度 - 跟來賓群心的相似度；正 = 主持人。|margin| 小的是待查。
ponytail: 一列只給一個人；一列裡兩人都有說話、或兩人同時說，只能靠待查交給耳朵。
"""
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from speechbrain.inference.speaker import EncoderClassifier
from speechbrain.utils.fetching import LocalStrategy

ROOT = Path(__file__).resolve().parent.parent
HOST = '福嶋晴菜'
SR = 16000
MAX_SEC = 8.0
MIN_SEC = 0.3


def load_episode(n):
    md = (ROOT / 'content' / 'episodes' / f'ep{n:02d}.md').read_text('utf8')
    vid = re.search(r'^youtube:\s*"[^"]*v=([\w-]{11})', md, re.M).group(1)
    guest = (re.search(r'^guest:\s*"([^"]*)"', md, re.M) or [None, ''])[1]
    body = md[md.index('## 【完整逐字稿】'):]
    lines = []
    for m in re.finditer(r'^\[(\d+):(\d{2}(?:\.\d)?)\] \[([^\]]+)\] (.*)$', body, re.M):
        lines.append({'t': f'{m[1]}:{m[2]}', 'sec': int(m[1]) * 60 + float(m[2]), 'sp': m[3], 'text': m[4]})
    for a, b in zip(lines, lines[1:] + [None]):
        a['end'] = min(b['sec'] if b else a['sec'] + 4, a['sec'] + MAX_SEC)
    return vid, guest, lines


def embed(model, wav, lines):
    out = []
    for ln in lines:
        seg = wav[int(ln['sec'] * SR):int(ln['end'] * SR)]
        if len(seg) < MIN_SEC * SR:
            out.append(None)
            continue
        with torch.no_grad():
            e = model.encode_batch(torch.from_numpy(seg).float().unsqueeze(0)).squeeze().numpy()
        out.append(e / np.linalg.norm(e))
    return out


def unit(v):
    return v / np.linalg.norm(v)


def main():
    ep, ref = int(sys.argv[1]), int(sys.argv[2])
    model = EncoderClassifier.from_hparams(
        source='speechbrain/spkrec-ecapa-voxceleb',
        savedir=str(ROOT / 'scratch' / 'ecapa'),
        local_strategy=LocalStrategy.COPY,
    )

    rvid, _, rlines = load_episode(ref)
    rwav, sr = sf.read(ROOT / 'scratch' / 'audio' / f'{rvid}.wav', dtype='float32')
    assert sr == SR, sr
    # 範本只用 2 秒以上、標成主持人的列
    rlines = [l for l in rlines if l['sp'] == HOST and l['end'] - l['sec'] >= 2]
    host_ref = unit(np.mean([e for e in embed(model, rwav, rlines) if e is not None], axis=0))

    vid, guest, lines = load_episode(ep)
    wav, sr = sf.read(ROOT / 'scratch' / 'audio' / f'{vid}.wav', dtype='float32')
    assert sr == SR, sr
    E = embed(model, wav, lines)
    idx = [i for i, e in enumerate(E) if e is not None]
    X = np.stack([E[i] for i in idx])
    long_ = np.array([lines[i]['end'] - lines[i]['sec'] >= 2 for i in idx])

    # 2-means：起點 = 最像範本的長列 / 最不像範本的長列；群心只用長列算，短列雜訊大
    sim_ref = X @ host_ref
    c = [X[np.where(long_)[0][np.argmax(sim_ref[long_])]], X[np.where(long_)[0][np.argmin(sim_ref[long_])]]]
    for _ in range(20):
        lab = np.argmax(np.stack([X @ c[0], X @ c[1]], 1), 1)
        c = [unit(X[(lab == k) & long_].mean(0)) for k in (0, 1)]
    h, g = (c[0], c[1]) if c[0] @ host_ref >= c[1] @ host_ref else (c[1], c[0])
    margin = X @ h - X @ g

    rows = []
    for j, i in enumerate(idx):
        ln = lines[i]
        rows.append({'i': i, 't': ln['t'], 'dur': round(ln['end'] - ln['sec'], 1), 'cur': ln['sp'],
                     'pred': HOST if margin[j] > 0 else guest, 'margin': round(float(margin[j]), 3), 'text': ln['text']})
    out = ROOT / 'scratch' / f'voice-ep{ep:02d}.json'
    out.write_text(json.dumps({'hostRefSim': [round(float(h @ host_ref), 3), round(float(g @ host_ref), 3)], 'rows': rows},
                              ensure_ascii=False, indent=1), 'utf8')

    single = [r for r in rows if '＆' not in r['cur'] and r['cur'] in (HOST, guest)]
    diff = [r for r in single if r['pred'] != r['cur']]
    print(f'群心跟範本的相似度：主持人群 {h @ host_ref:.3f}，來賓群 {g @ host_ref:.3f}')
    print(f'可比對 {len(single)} 列，跟現有標籤不同 {len(diff)} 列 → {out}')
    for r in diff:
        print(f"{r['t']:>8} {r['dur']:>4}s {r['margin']:+.3f} {r['cur']} → {r['pred']}  {r['text'][:40]}")


if __name__ == '__main__':
    main()
