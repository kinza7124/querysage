"""Collect everything the Hugging Face Space needs into deploy/hf-space/build/.

    python deploy/hf-space/assemble.py
    hf upload YOUR-USERNAME/querysage deploy/hf-space/build . --repo-type=space
"""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
OUT = HERE / "build"

FILES = {
    HERE / "Dockerfile": "Dockerfile",
    HERE / "start.sh": "start.sh",
    HERE / "README.md": "README.md",
    ROOT / "app" / "backend" / "main.py": "app/backend/main.py",
    ROOT / "app" / "backend" / "engine.py": "app/backend/engine.py",
    ROOT / "app" / "backend" / "requirements.txt": "app/backend/requirements.txt",
}
FRONTEND_SKIP = {"node_modules", "dist", ".env", ".env.local"}


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    for src, dst in FILES.items():
        target = OUT / dst
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, target)
    fe = ROOT / "app" / "frontend"
    shutil.copytree(fe, OUT / "app" / "frontend", ignore=lambda d, names: [n for n in names if n in FRONTEND_SKIP])

    # Unix line endings for the shell script, regardless of the editor's settings.
    sh = OUT / "start.sh"
    sh.write_bytes(sh.read_bytes().replace(b"\r\n", b"\n"))

    docker = (OUT / "Dockerfile").read_text(encoding="utf-8")
    if "YOUR-USERNAME" in docker:
        print("WARNING: set GGUF_URL in deploy/hf-space/Dockerfile to your model's download link before uploading.")

    files = sorted(p.relative_to(OUT).as_posix() for p in OUT.rglob("*") if p.is_file())
    print(f"Space folder ready: {OUT}  ({len(files)} files)")
    for f in files:
        if not f.startswith("app/frontend/src/"):
            print("  ", f)


if __name__ == "__main__":
    main()
