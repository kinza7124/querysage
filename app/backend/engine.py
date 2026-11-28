"""Model engines for QuerySage.

* LlamaCppEngine - loads the fine-tuned GGUF directly inside the backend process (llama.cpp).
                   No extra service to install. Default when the GGUF file is present.
* OllamaEngine   - calls an Ollama server that has the `querysage` model (used by the Docker Space).

Pick one with QS_ENGINE=auto | llamacpp | ollama (default: auto).
"""
from __future__ import annotations

import asyncio
import os
import threading
import time
from pathlib import Path

import httpx

BACKEND_DIR = Path(__file__).resolve().parent
ROOT = BACKEND_DIR.parent.parent
DEFAULT_GGUF = ROOT / "deploy" / "querysage-Q8_0.gguf"
STOP = ["<|im_end|>", "<|endoftext|>", "<|im_start|>"]


class EngineError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def chatml_prompt(system: str, user: str) -> str:
    """Qwen3 chat template with thinking disabled - byte-for-byte the format used in training
    (tokenizer.apply_chat_template(..., add_generation_prompt=True, enable_thinking=False))."""
    return (
        f"<|im_start|>system\n{system}<|im_end|>\n"
        f"<|im_start|>user\n{user}<|im_end|>\n"
        "<|im_start|>assistant\n<think>\n\n</think>\n\n"
    )


def quant_of(path: Path) -> str | None:
    for q in ("Q8_0", "Q6_K", "Q5_K_M", "Q4_K_M", "Q4_0", "F16", "BF16"):
        if q.lower() in path.name.lower():
            return q
    return None


# ----------------------------------------------------------------------------- llama.cpp (embedded)

class LlamaCppEngine:
    kind = "llama.cpp"

    def __init__(self, path: Path, n_ctx: int = 4096, threads: int | None = None):
        self.path = path
        self.n_ctx = n_ctx
        self.threads = threads
        self._llm = None
        self._error: str | None = None
        self._lock = threading.RLock()   # llama.cpp contexts are not thread-safe: one generation at a time

    def load(self):
        with self._lock:
            if self._llm is None and self._error is None:
                try:
                    from llama_cpp import Llama

                    kwargs = {"model_path": str(self.path), "n_ctx": self.n_ctx, "verbose": False}
                    if self.threads:
                        kwargs["n_threads"] = self.threads
                    self._llm = Llama(**kwargs)
                except Exception as e:  # bad file, out of memory, ...
                    self._error = f"Could not load {self.path.name}: {e}"
            if self._error:
                raise EngineError(503, self._error)
            return self._llm

    def preload_in_background(self):
        if self.path.is_file():
            threading.Thread(target=lambda: self._safe_load(), daemon=True).start()

    def _safe_load(self):
        try:
            self.load()
        except EngineError:
            pass

    def status(self) -> dict:
        ok = self.path.is_file() and self._error is None
        detail = None
        if not self.path.is_file():
            detail = f"Model file not found: {self.path}. Download the GGUF into the deploy folder."
        elif self._error:
            detail = self._error
        return {"ok": ok, "name": "querysage", "engine": self.kind, "variant": quant_of(self.path),
                "file": self.path.name, "loaded": self._llm is not None, "url": None, "detail": detail}

    def _generate(self, system: str, user: str, max_tokens: int) -> tuple[str, int, float]:
        llm = self.load()
        with self._lock:
            t0 = time.perf_counter()
            out = llm.create_completion(
                chatml_prompt(system, user),
                max_tokens=max_tokens,
                temperature=0.0,          # deterministic, as in evaluation
                top_p=1.0,
                repeat_penalty=1.0,
                stop=STOP,
            )
            seconds = time.perf_counter() - t0
        text = out["choices"][0]["text"]
        tokens = int(out.get("usage", {}).get("completion_tokens") or 0)
        return text, tokens, seconds

    async def generate(self, system: str, user: str, max_tokens: int = 512) -> tuple[str, int, float]:
        if not self.path.is_file():
            raise EngineError(503, f"Model file not found: {self.path}")
        return await asyncio.to_thread(self._generate, system, user, max_tokens)


# ----------------------------------------------------------------------------- Ollama (external)

class OllamaEngine:
    kind = "ollama"

    def __init__(self, url: str, model: str, hint: str | None = None):
        self.url = url.rstrip("/")
        self.model = model
        self.hint = hint  # extra advice shown when Ollama isn't reachable

    def preload_in_background(self):
        pass

    async def status_async(self) -> dict:
        st = {"ok": False, "name": self.model, "engine": self.kind, "variant": None, "file": None,
              "loaded": False, "url": self.url, "detail": None}
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                tags = (await client.get(f"{self.url}/api/tags")).json()
            names = [m.get("name", "") for m in tags.get("models", [])]
            st["ok"] = any(n == self.model or n.split(":")[0] == self.model for n in names)
            if not st["ok"]:
                st["detail"] = f"Ollama is running, but the model '{self.model}' is not installed."
        except Exception:
            st["detail"] = f"Ollama is not running at {self.url}." + (f" {self.hint}" if self.hint else "")
        return st

    async def generate(self, system: str, user: str, max_tokens: int = 512) -> tuple[str, int, float]:
        payload = {
            "model": self.model, "stream": False, "format": "json",   # thinking is disabled by the Modelfile template
            "options": {"temperature": 0, "num_predict": max_tokens, "num_ctx": 4096},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        }
        try:
            async with httpx.AsyncClient(timeout=120) as client:
                r = await client.post(f"{self.url}/api/chat", json=payload)
        except httpx.HTTPError:
            raise EngineError(503, f"Cannot reach Ollama at {self.url}. Is it running?")
        if r.status_code == 404:
            raise EngineError(503, f"Model '{self.model}' is not installed in Ollama. Run: ollama create {self.model} -f Modelfile")
        if r.status_code != 200:
            raise EngineError(502, f"Ollama error: {r.text[:300]}")
        data = r.json()
        eval_ns = data.get("eval_duration") or 0
        return data.get("message", {}).get("content", ""), int(data.get("eval_count") or 0), eval_ns / 1e9


# ----------------------------------------------------------------------------- selection

def make_engine():
    choice = os.getenv("QS_ENGINE", "auto").strip().lower()
    gguf = Path(os.getenv("QS_GGUF") or DEFAULT_GGUF)
    if not gguf.is_absolute():
        gguf = (BACKEND_DIR / gguf).resolve()
    ollama = OllamaEngine(os.getenv("QS_OLLAMA_URL", "http://127.0.0.1:11434"), os.getenv("QS_MODEL", "querysage"),
                          hint=f"Or put the GGUF at {gguf} to run the model inside the backend.")
    if choice == "ollama":
        return ollama
    try:
        import llama_cpp  # noqa: F401
        has_llama = True
    except ImportError:
        has_llama = False
    if choice in ("llamacpp", "llama.cpp", "llama-cpp"):
        if not has_llama:
            raise RuntimeError("QS_ENGINE=llamacpp but llama-cpp-python is not installed (see requirements.txt).")
        return LlamaCppEngine(gguf, threads=int(os.getenv("QS_THREADS", "0")) or None)
    # auto: embedded llama.cpp when it is installed and the GGUF is present, otherwise Ollama
    if has_llama and gguf.is_file():
        return LlamaCppEngine(gguf, threads=int(os.getenv("QS_THREADS", "0")) or None)
    return ollama
