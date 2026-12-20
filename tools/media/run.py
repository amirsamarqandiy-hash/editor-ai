"""EDITORA media vositalari (faqat shu kompyuterda, internet ishlatilmaydi).

Chaqirish: python run.py <vosita> <ffmpeg> <kirish-fayli> <ish-papkasi> <boshlanish> <tugash> [qo'shimcha...]
  silence  <chegara-dB> <chet-soniya>   — jim joylarni topadi (auto-editor), qoldiriladigan bo'laklarni qaytaradi
  scenes   <sezgirlik>                  — sahna almashinuvlarini topadi (PySceneDetect)
  stems    <keep: vocals|music>         — vokal va musiqani ajratadi (Demucs): vocals.wav, music.wav;
                                           video bo'lsa — video.mp4 (tanlangan ovoz bilan)
  bgremove <fon: black|white|green|blur> <sifat: fast|best> — odam orqasidagi fonni almashtiradi (rembg): video.mp4

Chiqish qatorlari: EDITORA_PROGRESS <0..1>, EDITORA_RESULT <json>, EDITORA_ERROR <kod>.
Vaqtlar manba fayl bo'yicha soniyada.
"""
import json
import os
import subprocess
import sys


def progress(value):
    print(f"EDITORA_PROGRESS {max(0.0, min(1.0, value)):.3f}", flush=True)


def fail(code):
    print(f"EDITORA_ERROR {code}", flush=True)
    sys.exit(3)


def result(data):
    print("EDITORA_RESULT " + json.dumps(data), flush=True)


def run_ffmpeg(ffmpeg, args):
    done = subprocess.run([ffmpeg, "-v", "error", "-y", *args], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if done.returncode != 0:
        fail("ffmpeg-failed")


def extract_wav(ffmpeg, src, start, end, path, rate, channels):
    run_ffmpeg(ffmpeg, ["-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", src, "-vn", "-ac", str(channels), "-ar", str(rate), "-c:a", "pcm_s16le", path])


# ---------- Jimliklarni kesish (auto-editor) ----------
def silence(ffmpeg, src, work, start, end, threshold_db, margin):
    """auto-editor har bir kadr uchun ovoz balandligini beradi; chegaradan past joylar jim hisoblanadi."""
    wav = os.path.join(work, "audio.wav")
    extract_wav(ffmpeg, src, start, end, wav, 16000, 1)
    progress(0.2)
    exe = os.path.join(os.path.dirname(sys.executable), "auto-editor.exe" if os.name == "nt" else "auto-editor")
    rate = 30
    done = subprocess.run([exe, "levels", wav, "--edit", "audio", "--timebase", str(rate)], capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if done.returncode != 0:
        fail("tool-failed")
    levels = []
    for line in done.stdout.splitlines():
        try:
            levels.append(float(line.strip()))
        except ValueError:
            continue  # sarlavha qatorlari
    if not levels:
        fail("no-audio")
    progress(0.8)
    limit = 10 ** (threshold_db / 20)  # dB -> chiziqli (auto-editor 0..1 qiymat beradi)
    loud = [value > limit for value in levels]
    # Chet: ovozli joy atrofida `margin` soniya qoldiriladi (so'z boshi/oxiri kesilmasin)
    pad = int(round(margin * rate))
    keep = loud[:]
    for i, on in enumerate(loud):
        if on:
            for j in range(max(0, i - pad), min(len(loud), i + pad + 1)):
                keep[j] = True
    ranges = []
    i = 0
    while i < len(keep):
        if keep[i]:
            j = i
            while j < len(keep) and keep[j]:
                j += 1
            ranges.append([start + i / rate, min(end, start + j / rate)])
            i = j
        else:
            i += 1
    # Juda qisqa bo'laklar (0.2 s dan kam) tashlanadi
    ranges = [[round(a, 3), round(b, 3)] for a, b in ranges if b - a >= 0.2]
    result({"ranges": ranges})


# ---------- Sahnalarga bo'lish (PySceneDetect) ----------
def scenes(ffmpeg, src, work, start, end, threshold):
    try:
        from scenedetect import ContentDetector, SceneManager, open_video
    except ImportError:
        fail("tool-missing")
    video = open_video(src)
    manager = SceneManager()
    manager.auto_downscale = True  # kichik o'lchamda tahlil: kuchsiz kompyuterda tez
    manager.add_detector(ContentDetector(threshold=threshold, min_scene_len=12))
    fps = video.frame_rate or 30
    video.seek(start)
    total = max(1, int((end - start) * fps))
    counter = {"n": 0}

    def tick(_frame, _cuts):
        counter["n"] += 1
        if counter["n"] % 15 == 0:
            progress(counter["n"] / total)

    manager.detect_scenes(video, end_time=end, callback=tick)
    cuts = []
    for scene_start, _scene_end in manager.get_scene_list():
        t = scene_start.seconds if hasattr(scene_start, "seconds") else scene_start.get_seconds()
        if start + 0.3 < t < end - 0.3:
            cuts.append(round(t, 3))
    result({"cuts": sorted(set(cuts))})


# ---------- Ovozni ajratish (Demucs) ----------
def has_video(ffmpeg, src):
    probe = subprocess.run([ffmpeg.replace("ffmpeg", "ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_type", "-of", "csv=p=0", src], capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return "video" in probe.stdout


def stems(ffmpeg, src, work, start, end, keep):
    try:
        import numpy as np
        import soundfile as sf
        import torch
        from demucs.apply import apply_model
        from demucs.pretrained import get_model
    except ImportError:
        fail("tool-missing")
    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    wav_path = os.path.join(work, "input.wav")
    extract_wav(ffmpeg, src, start, end, wav_path, 44100, 2)
    progress(0.05)
    try:
        model = get_model("htdemucs")
    except Exception:
        fail("model-missing")
    model.eval()
    data, rate = sf.read(wav_path, dtype="float32", always_2d=True)
    audio = torch.from_numpy(data.T.copy())
    ref = audio.mean(0)
    mean, std = ref.mean(), ref.std() + 1e-8
    audio = (audio - mean) / std
    # Xotira kam (3.8 GB): qisqa bo'laklarda, bitta oqimda ishlaymiz
    chunk = 30 * rate
    length = audio.shape[1]
    parts = []
    for offset in range(0, length, chunk):
        piece = audio[:, offset : offset + chunk]
        with torch.no_grad():
            out = apply_model(model, piece[None], shifts=0, split=True, overlap=0.1, segment=7, progress=False, num_workers=0)[0]
        parts.append(out * std + mean)
        progress(0.05 + 0.85 * min(1.0, (offset + chunk) / length))
    sources = torch.cat(parts, dim=2)
    names = model.sources  # drums, bass, other, vocals
    vocals = sources[names.index("vocals")]
    music = sources.sum(0) - vocals
    for name, tensor in (("vocals", vocals), ("music", music)):
        array = tensor.clamp(-1, 1).numpy().T
        sf.write(os.path.join(work, f"{name}.wav"), array.astype(np.float32), rate, subtype="PCM_16")
    files = ["vocals.wav", "music.wav"]
    if has_video(ffmpeg, src):
        # Video kadrlari o'zgarmaydi, faqat ovozi tanlangan qism bilan almashtiriladi
        run_ffmpeg(ffmpeg, ["-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", src, "-i", os.path.join(work, f"{keep}.wav"),
                            "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", os.path.join(work, "video.mp4")])
        files.append("video.mp4")
    progress(1)
    result({"files": files})


# ---------- Fonni olib tashlash (rembg) ----------
BACKGROUNDS = {"black": (0, 0, 0), "white": (255, 255, 255), "green": (0, 177, 64)}


def bgremove(ffmpeg, src, work, start, end, background, quality):
    try:
        import numpy as np
        from PIL import Image, ImageFilter
        from rembg import new_session, remove
    except ImportError:
        fail("tool-missing")
    probe = subprocess.run([ffmpeg.replace("ffmpeg", "ffprobe"), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "json", src], capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    try:
        info = json.loads(probe.stdout)["streams"][0]
        num, den = info["r_frame_rate"].split("/")
        fps = min(30.0, float(num) / float(den))
        width, height = int(info["width"]), int(info["height"])
    except Exception:
        fail("ffmpeg-failed")
    # 720p dan katta bo'lsa kichraytiramiz (kuchsiz kompyuter); juft o'lcham — H.264 talabi
    scale = min(1.0, 720 / min(width, height))
    w, h = int(width * scale) // 2 * 2, int(height * scale) // 2 * 2
    try:
        session = new_session("u2netp" if quality == "fast" else "u2net")
    except Exception:
        fail("model-missing")
    frames = max(1, int(round((end - start) * fps)))
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    reader = subprocess.Popen([ffmpeg, "-v", "error", "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", src, "-vf", f"fps={fps},scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=flags)
    out_path = os.path.join(work, "video.mp4")
    writer = subprocess.Popen(
        [ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", f"{fps}", "-i", "-",
         "-ss", f"{start:.3f}", "-t", f"{end - start:.3f}", "-i", src,
         "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", out_path],
        stdin=subprocess.PIPE, stderr=subprocess.DEVNULL, creationflags=flags)
    size = w * h * 3
    color = BACKGROUNDS.get(background)
    done = 0
    while True:
        raw = reader.stdout.read(size)
        if len(raw) < size:
            break
        frame = Image.frombytes("RGB", (w, h), raw)
        mask = remove(frame, session=session, only_mask=True, post_process_mask=True)
        if color is None:
            back = frame.resize((max(1, w // 8), max(1, h // 8))).filter(ImageFilter.GaussianBlur(3)).resize((w, h))
        else:
            back = Image.new("RGB", (w, h), color)
        writer.stdin.write(Image.composite(frame, back, mask.convert("L")).tobytes())
        done += 1
        progress(done / frames)
    reader.wait()
    writer.stdin.close()
    if writer.wait() != 0 or done == 0:
        fail("ffmpeg-failed")
    result({"files": ["video.mp4"]})


def main():
    tool, ffmpeg, src, work = sys.argv[1:5]
    start, end = float(sys.argv[5]), float(sys.argv[6])
    extra = sys.argv[7:]
    if tool == "silence":
        silence(ffmpeg, src, work, start, end, float(extra[0]), float(extra[1]))
    elif tool == "scenes":
        scenes(ffmpeg, src, work, start, end, float(extra[0]))
    elif tool == "stems":
        stems(ffmpeg, src, work, start, end, "music" if extra[0] == "music" else "vocals")
    elif tool == "bgremove":
        bgremove(ffmpeg, src, work, start, end, extra[0], extra[1])
    else:
        fail("bad-tool")


main()
