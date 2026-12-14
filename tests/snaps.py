#!/usr/bin/env python3
"""Find every burst of change in a screen recording of the QA Studio window and say how snappy each one is.
usage: snaps.py video.mp4 [sheets_dir]
Record the real window first (it must be in front: motion only plays with focus; the window's place from the
computer-use app_list_windows bounds, in screen pixels):
  ffmpeg -f avfoundation -capture_cursor 0 -framerate 60 -i "Capture screen 0:none" -t 34 -vf "crop=W:H:X:Y" \
         -c:v libx264 -preset ultrafast -crf 18 out.mp4
then press the keys 1.5 s apart, so each burst is one action. Written 2026-12-01.
Per frame: mean absolute grey difference to the frame before, over the whole window and over the stage (the photos).
A burst = frames with change, gaps of up to 3 quiet frames allowed. snap% = share of the burst's change in its biggest
frame: near 100% = one-frame snap; low = spread over many frames (moving)."""
import subprocess, sys, os

W, H = 186, 117
STAGE = (0.28, 0.12, 0.995, 0.80)  # x0, y0, x1, y1 as fractions of the window
video = sys.argv[1]
sheets = sys.argv[2] if len(sys.argv) > 2 else None
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-vf', f'scale={W}:{H},format=gray', '-f', 'rawvideo', '-'],
                     capture_output=True, check=True).stdout
n = len(raw) // (W * H)
frames = [raw[i * W * H:(i + 1) * W * H] for i in range(n)]
sx0, sy0, sx1, sy1 = int(STAGE[0] * W), int(STAGE[1] * H), int(STAGE[2] * W), int(STAGE[3] * H)
stage_idx = [y * W + x for y in range(sy0, sy1) for x in range(sx0, sx1)]

def diff(a, b, idx=None):
    if idx is None:
        return sum(abs(p - q) for p, q in zip(a, b)) / len(a)
    return sum(abs(a[i] - b[i]) for i in idx) / len(idx)

whole = [0.0] + [diff(frames[i - 1], frames[i]) for i in range(1, n)]
stage = [0.0] + [diff(frames[i - 1], frames[i], stage_idx) for i in range(1, n)]
TH = 0.15
bursts, cur, quiet = [], None, 0
for i, d in enumerate(whole):
    if d > TH:
        if cur is None:
            cur = [i, i]
        cur[1] = i
        quiet = 0
    elif cur is not None:
        quiet += 1
        if quiet > 3:
            bursts.append(cur); cur = None
if cur:
    bursts.append(cur)
print(f'{n} frames ({n / 60:.1f} s at 60 fps), {len(bursts)} bursts')
print(' start   frames  ms    whole: total  max  snap%   stage: total  max  snap%')
for a, b in bursts:
    w, s = whole[a:b + 1], stage[a:b + 1]
    moving = sum(1 for d in w if d > TH)
    tw, ts = sum(w), sum(s)
    print(f'{a / 60:6.2f}s  {moving:4d}  {(b - a + 1) * 1000 / 60:5.0f}   {tw:7.1f} {max(w):5.1f} {100 * max(w) / tw:5.0f}    {ts:7.1f} {max(s):5.1f} {100 * max(s) / ts if ts else 0:5.0f}')
if sheets:
    os.makedirs(sheets, exist_ok=True)
    for k, (a, b) in enumerate(bursts):
        start = max(0, a - 1)
        # every 2nd frame from just before the burst: 12 frames = 400 ms
        sel = '+'.join(f'eq(n\\,{start + 2 * j})' for j in range(12))
        out = os.path.join(sheets, f'burst{k:02d}_{a / 60:05.2f}s.jpg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-vf', f"select='{sel}',scale=620:-1,tile=4x3:padding=4",
                        '-frames:v', '1', '-q:v', '4', out], check=True)
    print('sheets in', sheets)
