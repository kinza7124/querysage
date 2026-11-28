"""Package the processed dataset into a ready-to-use folder + zip.

    python dataset/pipeline/package.py

Output: dataset/querysage-mysql-debug/
    README.md                      dataset card (Hugging Face format)
    data/{train,validation,test,test_real}.jsonl   full records (messages + metadata)
    data/{...}.parquet             same, as Parquet
    preview/{...}.csv              readable columns only (opens in Excel / Google Sheets)
    stats.json, token_stats.json
dataset/querysage-mysql-debug.zip  upload this to Colab / Kaggle
"""
import json
import os
import shutil

import pandas as pd

PIPE = os.path.dirname(os.path.abspath(__file__))                   # dataset/pipeline
ROOT = os.path.dirname(os.path.dirname(PIPE))                       # repo root
SRC = os.path.join(PIPE, "work", "processed")
DST = os.path.join(ROOT, "dataset", "querysage-mysql-debug")
SPLITS = {"train": "train", "val": "validation", "test": "test", "test_real": "test_real"}
PREVIEW_COLS = ["id", "error_type", "error_code", "error_shown", "schema", "broken_query", "error_message",
                "fixed_query", "cause", "explanation", "domain", "source"]

CONFIGS = """configs:
- config_name: default
  data_files:
  - split: train
    path: data/train.jsonl
  - split: validation
    path: data/validation.jsonl
  - split: test
    path: data/test.jsonl
  - split: test_real
    path: data/test_real.jsonl
"""


def main():
    if os.path.exists(DST):
        shutil.rmtree(DST)
    os.makedirs(os.path.join(DST, "data"))
    os.makedirs(os.path.join(DST, "preview"))
    for src, dst in SPLITS.items():
        recs = [json.loads(l) for l in open(os.path.join(SRC, f"{src}.jsonl"), encoding="utf-8")]
        for r in recs:
            r["split"] = dst
        with open(os.path.join(DST, "data", f"{dst}.jsonl"), "w", encoding="utf-8") as f:
            for r in recs:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        df = pd.DataFrame(recs)
        df["error_code"] = df["error_code"].astype("Int64")
        df.to_parquet(os.path.join(DST, "data", f"{dst}.parquet"), index=False)
        df[PREVIEW_COLS].to_csv(os.path.join(DST, "preview", f"{dst}.csv"), index=False, encoding="utf-8-sig")
        print(f"{dst:10s} {len(recs):5d} records")
    for f in ("stats.json", "token_stats.json"):
        shutil.copy(os.path.join(SRC, f), DST)

    card = open(os.path.join(PIPE, "README.md"), encoding="utf-8").read()
    card = card.replace("---\nlicense:", "---\n" + CONFIGS + "license:", 1)
    for a, b in [("`train.jsonl`", "`data/train.jsonl`"), ("`val.jsonl`", "`data/validation.jsonl`"),
                 ("`test.jsonl`", "`data/test.jsonl`"), ("`test_real.jsonl`", "`data/test_real.jsonl`")]:
        card = card.replace(a, b)
    card += """
## Load it

```python
from datasets import load_dataset
ds = load_dataset("json", data_files={
    "train": "data/train.jsonl", "validation": "data/validation.jsonl",
    "test": "data/test.jsonl", "test_real": "data/test_real.jsonl"})
print(ds["train"][0]["messages"])
```
`preview/*.csv` has the same examples with only the readable columns, so you can browse them in Excel or Google Sheets.
"""
    open(os.path.join(DST, "README.md"), "w", encoding="utf-8").write(card)

    zip_base = os.path.join(ROOT, "dataset", "querysage-mysql-debug")
    shutil.make_archive(zip_base, "zip", os.path.dirname(DST), os.path.basename(DST))
    print("zip:", zip_base + ".zip", f"{os.path.getsize(zip_base + '.zip') / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
