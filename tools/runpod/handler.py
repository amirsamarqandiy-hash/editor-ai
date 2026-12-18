"""EDITORA AI — RunPod Serverless GPU ishchisi (Blender render).

Kirish (job["input"]):
    {"params": {...render_scene.py sozlamalari...}, "images": {"logo": "<base64 PNG>", "product": "<base64 PNG>"}}
Chiqish:
    {"video_b64": "...", "size": son, "device": "OPTIX 1" | "CPU 0"}  yoki  {"error": "kod"}

Xavfsizlik: sozlamalarni render_scene.py qat'iy tekshiradi; rasmlar PNG belgisi bo'yicha tekshiriladi va
server tanlagan nom bilan yoziladi; Blender shellsiz, skriptlarsiz va internetsiz ishga tushadi.

Mahalliy sinov (RunPod'siz): BLENDER_PATH=... python handler.py --local input.json
"""

import base64
import json
import os
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER = os.environ.get("BLENDER_PATH", "/opt/blender/blender")
TIMEOUT = int(os.environ.get("RENDER_TIMEOUT_SECONDS", str(30 * 60)))
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_VIDEO_BYTES = 8 * 1024 * 1024  # RunPod javobi ~10 MB dan oshmasligi uchun
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def find_script():
    for candidate in (os.path.join(HERE, "render_scene.py"), os.path.join(HERE, "..", "blender", "render_scene.py")):
        if os.path.isfile(candidate):
            return os.path.abspath(candidate)
    raise FileNotFoundError("render_scene.py topilmadi")


def run_job(job_input, on_progress=None):
    if not isinstance(job_input, dict) or not isinstance(job_input.get("params"), dict):
        return {"error": "bad-request"}
    params = dict(job_input["params"])
    images = job_input.get("images") or {}
    if not isinstance(images, dict) or set(images) - {"logo", "product"}:
        return {"error": "bad-request"}

    with tempfile.TemporaryDirectory(prefix="editora-") as work:
        for name, encoded in images.items():
            try:
                raw = base64.b64decode(encoded, validate=True)
            except (ValueError, TypeError):
                return {"error": "bad-image"}
            if len(raw) > MAX_IMAGE_BYTES or not raw.startswith(PNG_MAGIC):
                return {"error": "bad-image"}
            with open(os.path.join(work, f"{name}.png"), "wb") as handle:
                handle.write(raw)
            params[name] = f"{name}.png"
        # Render serverida doim Cycles va GPU
        params["engine"] = "cycles"
        params["gpu"] = True
        params_path = os.path.join(work, "params.json")
        with open(params_path, "w", encoding="utf-8") as handle:
            json.dump(params, handle)
        output = os.path.join(work, "result.mp4")

        command = [BLENDER, "--background", "--factory-startup", "--disable-autoexec", "--offline-mode", "--python-exit-code", "1", "--python", find_script(), "--", params_path, output]
        started = time.monotonic()
        process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")
        device = "?"
        param_error = ""
        done = False
        tail = []
        try:
            for line in process.stdout:
                line = line.rstrip()
                if line.startswith("EDITORA_PROGRESS "):
                    _, frame, total, seconds = line.split(" ")
                    if on_progress:
                        on_progress(int(frame), int(total), float(seconds))
                elif line.startswith("EDITORA_DEVICE "):
                    device = line[len("EDITORA_DEVICE ") :]
                elif line.startswith("EDITORA_ERROR "):
                    param_error = line[len("EDITORA_ERROR ") :]
                elif line == "EDITORA_DONE":
                    done = True
                else:
                    tail.append(line)
                    tail = tail[-30:]
                if time.monotonic() - started > TIMEOUT:
                    process.kill()
                    return {"error": "timeout"}
            process.wait(timeout=30)
        finally:
            if process.poll() is None:
                process.kill()

        if param_error:
            print("[worker] sozlama xatosi:", param_error, flush=True)
            return {"error": "bad-params"}
        if process.returncode != 0 or not done:
            print("[worker] Blender tugamadi:\n" + "\n".join(tail), flush=True)
            return {"error": "blender-failed"}
        if not os.path.isfile(output):
            return {"error": "blender-failed"}
        size = os.path.getsize(output)
        with open(output, "rb") as handle:
            data = handle.read()
        if size < 1024 or data[4:8] != b"ftyp":
            return {"error": "blender-failed"}
        if size > MAX_VIDEO_BYTES:
            return {"error": "too-large"}
        return {"video_b64": base64.b64encode(data).decode("ascii"), "size": size, "device": device}


def handler(job):
    import runpod  # faqat RunPod ichida kerak

    def progress(frame, total, seconds):
        runpod.serverless.progress_update(job, f"EDITORA_PROGRESS {frame} {total} {seconds}")

    return run_job(job.get("input"), progress)


if __name__ == "__main__":
    if "--local" in sys.argv:
        with open(sys.argv[sys.argv.index("--local") + 1], encoding="utf-8") as handle:
            result = run_job(json.load(handle), lambda f, t, s: print(f"kadr {f}/{t} ({s:.1f} s)", flush=True))
        print({k: (v if k != "video_b64" else f"<{len(v)} belgi>") for k, v in result.items()})
        if "video_b64" in result and "--save" in sys.argv:
            with open(sys.argv[sys.argv.index("--save") + 1], "wb") as handle:
                handle.write(base64.b64decode(result["video_b64"]))
    else:
        import runpod

        runpod.serverless.start({"handler": handler})
