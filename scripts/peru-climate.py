"""Regenerate Peru map subset with itur==0.4.0 and numpy."""
from pathlib import Path
import json
import numpy as np
import itur

root = Path(itur.__file__).parent / "data"

def subset(source, step, south_first=False):
    a = np.load(root / source)["arr_0"]
    if not south_first:
        a = a[::-1]
    row = round(69 / step)
    col = round((96 if south_first else 276) / step)
    return a[row:row+round(24/step)+1,col:col+round(18/step)+1].tolist()

grids = dict(rain=subset("837/v7_r001.npz", .125, True),
             gradient=subset("453/v12_dn65m_01d00_v1.npz", .75),
             roughness=subset("530/v16_gtopo_30.npz", .5))
Path("src/core/peruClimate.json").write_text(json.dumps(grids,separators=(",",":"),allow_nan=False))
