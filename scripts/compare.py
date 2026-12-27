"""python scripts/compare.py <ref-folder> <tag> : reference left, ours right, plus tone numbers. Shots must exist in shots/ under that tag."""
import cv2, numpy as np, sys, os
S, tag = sys.argv[1], sys.argv[2]
rows = []
for ref, name in (('R_overview','overview'),('R_section','section-207'),('R_seat','seat-207-4-8'),('R_right','move-0.95-0.5'),('R_left','move-0.05-0.5')):
    f = f'shots/{tag}-{name}.png'
    if not os.path.exists(f): continue
    a = cv2.imread(f'{S}/{ref}.jpg'); b = cv2.resize(cv2.imread(f), (1440, 810), interpolation=cv2.INTER_AREA)
    rows.append(np.hstack([cv2.resize(x, (960, 540), interpolation=cv2.INTER_AREA) for x in (a, b)]))
    for n, im in (('ref ', a), ('ours', b)):
        c = im[90:660]; h = cv2.cvtColor(c, cv2.COLOR_BGR2HSV); L = cv2.cvtColor(c, cv2.COLOR_BGR2GRAY)
        print(f'{name:14} {n} rgb', c.reshape(-1, 3).mean(0)[::-1].round().astype(int), 'L5/25/50/75/95/99', np.percentile(L, [5,25,50,75,95,99]).astype(int), 'sat', int(h[..., 1].mean()))
cv2.imwrite(f'shots/{tag}-compare.jpg', np.vstack(rows))
