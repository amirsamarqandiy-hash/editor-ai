"""EDITORA AI — "Logo ochilishi" shablonining Blender sahnasi.

Ishga tushirish faqat tools/blender/render.mjs orqali:
    blender --background --factory-startup --disable-autoexec --offline-mode
            --python-exit-code 1 --python render_scene.py -- <params.json> <chiqish> [--still]

Xavfsizlik: foydalanuvchi ma'lumoti faqat JSON'dan o'qiladi, qat'iy tekshiriladi va
faqat MA'LUMOT sifatida ishlatiladi (matn obyekti, rang, son). eval/exec/subprocess yo'q.
Chiqish joyini params.json boshqara olmaydi.
"""

import json
import math
import os
import re
import random
import sys
import time

import bpy

RATIOS = {"16:9": (16, 9), "9:16": (9, 16), "1:1": (1, 1)}
RESOLUTIONS = {"360p": 360, "720p": 720, "1080p": 1080, "2160p": 2160}
TEMPLATES = ("logo-reveal", "product-spin", "text-promo", "video-fx")
CAMERAS = ("static", "push", "orbit")
ENGINES = ("eevee", "cycles")
MATERIALS = {"matte": (0.0, 0.8), "glossy": (0.0, 0.18), "metal": (1.0, 0.28)}
FPS = (24, 30, 60)
COLOR_KEYS = ("background", "primary", "accent", "text")
ALLOWED_KEYS = {"template", "camera", "headline", "subtitle", "colors", "material", "duration", "ratio", "resolution", "fps", "logo", "product", "engine", "samples", "gpu"}
LOGO_NAME = re.compile(r"^[A-Za-z0-9 _.-]{1,80}\.(png|jpg|jpeg|webp)$", re.IGNORECASE)
MAX_PARAMS_BYTES = 16 * 1024


class ParamError(Exception):
    pass


def check_text(value, name, limit):
    if not isinstance(value, str) or len(value) > limit:
        raise ParamError(f"{name}: {limit} belgigacha matn bo'lishi kerak")
    if any(ord(ch) < 32 for ch in value):
        raise ParamError(f"{name}: boshqaruv belgilari mumkin emas")
    return value


def load_params(path):
    if os.path.getsize(path) > MAX_PARAMS_BYTES:
        raise ParamError("params.json juda katta")
    with open(path, encoding="utf-8-sig") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ParamError("params.json obyekt bo'lishi kerak")
    unknown = set(data) - ALLOWED_KEYS
    if unknown:
        raise ParamError(f"noma'lum maydon: {', '.join(sorted(unknown))}")

    data.setdefault("template", "logo-reveal")
    data.setdefault("camera", "push")
    data.setdefault("engine", "eevee")
    data.setdefault("samples", 64)
    data.setdefault("gpu", False)

    def choice(key, options):
        value = data.get(key)
        if not isinstance(value, (str, int)) or value not in options:
            raise ParamError(f"{key}: ruxsat etilgan qiymatlar: {', '.join(map(str, options))}")
        return value

    colors = data.get("colors")
    if not isinstance(colors, dict) or set(colors) != set(COLOR_KEYS):
        raise ParamError("colors: background, primary, accent, text bo'lishi kerak")
    for key in COLOR_KEYS:
        if not isinstance(colors[key], str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", colors[key]):
            raise ParamError(f"colors.{key}: #rrggbb ko'rinishida bo'lishi kerak")

    duration = data.get("duration")
    if type(duration) is not int or not 1 <= duration <= 15:
        raise ParamError("duration: 1 dan 15 soniyagacha butun son")

    def image_path(key):
        name = data.get(key)
        if name is None:
            return None
        # Faqat fayl nomi: yo'l (papka) berib bo'lmaydi, fayl params.json yonida turadi.
        if not isinstance(name, str) or not LOGO_NAME.fullmatch(name):
            raise ParamError(f"{key}: faqat rasm fayli nomi (png, jpg, webp)")
        full = os.path.join(os.path.dirname(os.path.abspath(path)), name)
        if not os.path.isfile(full):
            raise ParamError(f"{key} fayli topilmadi")
        return full

    logo_path = image_path("logo")
    product_path = image_path("product")
    samples = data.get("samples")
    if type(samples) is not int or not 4 <= samples <= 512:
        raise ParamError("samples: 4 dan 512 gacha butun son")
    if type(data.get("gpu")) is not bool:
        raise ParamError("gpu: true yoki false")
    template = choice("template", TEMPLATES)
    if template == "product-spin" and product_path is None:
        raise ParamError("product-spin shabloni uchun mahsulot rasmi kerak")

    return {
        "headline": check_text(data.get("headline"), "headline", 40),
        "subtitle": check_text(data.get("subtitle", ""), "subtitle", 50),
        "colors": colors,
        "material": choice("material", tuple(MATERIALS)),
        "duration": duration,
        "ratio": choice("ratio", tuple(RATIOS)),
        "resolution": choice("resolution", tuple(RESOLUTIONS)),
        "fps": choice("fps", FPS),
        "logo_path": logo_path,
        "product_path": product_path,
        "template": template,
        "camera": choice("camera", CAMERAS),
        "engine": choice("engine", ENGINES),
        "samples": samples,
        "gpu": data["gpu"],
    }


def linear_rgba(hex_color):
    def channel(value):
        c = value / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (*(channel(int(hex_color[i : i + 2], 16)) for i in (1, 3, 5)), 1.0)


def surface_material(name, color, metallic, roughness):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = linear_rgba(color)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    return material


def flat_material(name, color=None, image=None):
    """Yorug'likka bog'liq bo'lmagan material: matn va logo rangi aniq chiqadi."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    if image is None:
        emission.inputs["Color"].default_value = linear_rgba(color)
        links.new(emission.outputs["Emission"], output.inputs["Surface"])
        return material
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    links.new(texture.outputs["Color"], emission.inputs["Color"])
    links.new(texture.outputs["Alpha"], mix.inputs["Fac"])
    links.new(transparent.outputs["BSDF"], mix.inputs[1])
    links.new(emission.outputs["Emission"], mix.inputs[2])
    links.new(mix.outputs["Shader"], output.inputs["Surface"])
    return material


def add_object(obj, material=None):
    bpy.context.scene.collection.objects.link(obj)
    if material is not None:
        obj.data.materials.append(material)
    return obj


def add_text(name, body, size, z, material, max_width):
    curve = bpy.data.curves.new(name, type="FONT")
    curve.body = body
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.extrude = 0.04
    obj = add_object(bpy.data.objects.new(name, curve), material)
    obj.location = (0, 0, z)
    obj.rotation_euler = (math.radians(90), 0, 0)
    bpy.context.view_layer.update()
    width = obj.dimensions.x
    fit = min(1.0, max_width / width) if width > 0 else 1.0
    obj.scale = (fit, fit, fit)
    return obj


def rounded_card(size, depth, material):
    mesh = bpy.data.meshes.new("card")
    h, d = size / 2, depth / 2
    vertices = [(x, y, z) for x in (-h, h) for y in (-d, d) for z in (-h, h)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = add_object(bpy.data.objects.new("card", mesh), material)
    bevel = obj.modifiers.new("bevel", "BEVEL")
    bevel.width = size * 0.14
    bevel.segments = 6
    return obj


def key(obj, path, frame, value):
    setattr(obj, path, value)
    obj.keyframe_insert(data_path=path, frame=max(1, round(frame)))


def pop_in(obj, start, end, from_z_offset):
    """Matn pastdan ko'tarilib, kattalashib chiqadi."""
    x, y, z = obj.location
    scale = obj.scale.copy()
    key(obj, "scale", 1, (0, 0, 0))
    key(obj, "scale", start, (0, 0, 0))
    key(obj, "scale", end, scale)
    key(obj, "location", start, (x, y, z - from_z_offset))
    key(obj, "location", end, (x, y, z))


def image_plane(name, image_path, longest, material_name):
    """Rasm uchun tekis, shaffoflikni saqlaydigan sirt. Qaytaradi: (obyekt, kenglik, balandlik)."""
    image = bpy.data.images.load(image_path)
    width, height = image.size
    if width == 0 or height == 0:
        raise ParamError("rasmni o'qib bo'lmadi")
    fit = longest / max(width, height)
    half_w, half_h = width * fit / 2, height * fit / 2
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(
        [(-half_w, 0, -half_h), (half_w, 0, -half_h), (half_w, 0, half_h), (-half_w, 0, half_h)],
        [],
        [(0, 1, 2, 3)],
    )
    uv = mesh.uv_layers.new(name="uv")
    for index, coords in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[index].uv = coords
    obj = add_object(bpy.data.objects.new(name, mesh), flat_material(material_name, image=image))
    return obj, half_w * 2, half_h * 2


def disc(name, radius, material, segments=64):
    mesh = bpy.data.meshes.new(name)
    vertices = [(radius * math.cos(2 * math.pi * i / segments), 0, radius * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    mesh.from_pydata(vertices, [], [tuple(range(segments))])
    mesh.update()
    return add_object(bpy.data.objects.new(name, mesh), material)


def add_lights(p):
    for name, location, energy, color in (
        ("key", (-4, -5, 4), 600, (1.0, 1.0, 1.0)),
        ("fill", (5, -4, 0), 200, (1.0, 1.0, 1.0)),
        ("rim", (2, 2, 4), 500, linear_rgba(p["colors"]["accent"])[:3]),
    ):
        light = bpy.data.lights.new(name, type="AREA")
        light.energy = energy
        light.size = 3
        light.color = color
        obj = add_object(bpy.data.objects.new(name, light))
        obj.location = location
        obj.rotation_euler = obj.location.to_track_quat("Z", "Y").to_euler()


def add_titles(p, total, title_z, sub_z, start):
    text_material = flat_material("text", p["colors"]["text"])
    if p["headline"].strip():
        title = add_text("title", p["headline"], 1.0, title_z, text_material, 6.4)
        pop_in(title, total * start, total * (start + 0.17), 0.5)
    if p["subtitle"].strip():
        subtitle = add_text("subtitle", p["subtitle"], 0.48, sub_z, flat_material("sub", p["colors"]["accent"]), 6.2)
        pop_in(subtitle, total * (start + 0.15), total * (start + 0.33), 0.35)


def build_product(p, total):
    """Mahsulot rasmi orqa fon doirasi oldida to'liq aylanadi."""
    spinner = add_object(bpy.data.objects.new("spinner", None))
    spinner.location = (0, 0, 0.9)
    front, _, _ = image_plane("front", p["product_path"], 3.4, "product")
    back, _, _ = image_plane("back", p["product_path"], 3.4, "product-back")
    front.parent = spinner
    back.parent = spinner
    back.rotation_euler = (0, 0, math.radians(180))  # orqa tomonda ham rasm to'g'ri ko'rinadi
    front.location = (0, -0.02, 0)
    back.location = (0, 0.02, 0)
    glow = disc("glow", 2.7, flat_material("glow", p["colors"]["primary"]))
    glow.location = (0, 0.8, 0.9)
    key(spinner, "rotation_euler", 1, (0, 0, math.radians(-220)))
    key(spinner, "rotation_euler", total * 0.7, (0, 0, math.radians(8)))
    key(spinner, "rotation_euler", total, (0, 0, math.radians(20)))
    key(spinner, "scale", 1, (0.3, 0.3, 0.3))
    key(spinner, "scale", total * 0.4, (1, 1, 1))
    if p["logo_path"]:
        mark, _, _ = image_plane("logo", p["logo_path"], 0.8, "logo")
        mark.location = (0, -0.1, 3.3)
    add_lights(p)
    add_titles(p, total, -2.3, -3.3, 0.5)


def shade(hex_color, factor):
    """Rangni qoraytiradi (factor 0..1): 3D chuqurlik qatlamlari uchun."""
    channels = [round(int(hex_color[i : i + 2], 16) * factor) for i in (1, 3, 5)]
    return "#{:02x}{:02x}{:02x}".format(*channels)


def fade_material(name, color, alpha):
    """Yarim shaffof porlovchi sirt. Qaytaradi: (material, shaffoflik tuguni): tugun qiymatini animatsiya qilsa bo'ladi."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    links = material.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    transparent = nodes.new("ShaderNodeBsdfTransparent")
    mix = nodes.new("ShaderNodeMixShader")
    emission.inputs["Color"].default_value = linear_rgba(color)
    mix.inputs["Fac"].default_value = alpha
    links.new(transparent.outputs["BSDF"], mix.inputs[1])
    links.new(emission.outputs["Emission"], mix.inputs[2])
    links.new(mix.outputs["Shader"], output.inputs["Surface"])
    try:
        material.surface_render_method = "BLENDED"
    except (AttributeError, TypeError):
        pass
    return material, mix


def key_alpha(mix, frame, value):
    mix.inputs["Fac"].default_value = value
    mix.inputs["Fac"].keyframe_insert(data_path="default_value", frame=max(1, round(frame)))


def pop_overshoot(obj, start, end, from_z_offset):
    """Yozuv sakrab chiqib, biroz oshib ketib, joyiga o'rnashadi."""
    x, y, z = obj.location
    scale = obj.scale.copy()
    mid = start + (end - start) * 0.62
    key(obj, "scale", 1, (0, 0, 0))
    key(obj, "scale", start, (0, 0, 0))
    key(obj, "scale", mid, (scale.x * 1.14, scale.y * 1.14, scale.z * 1.14))
    key(obj, "scale", end, scale)
    key(obj, "location", start, (x, y, z - from_z_offset))
    key(obj, "location", end, (x, y, z))


def ring(name, radius, thickness, material, segments=96):
    mesh = bpy.data.meshes.new(name)
    inner = radius - thickness
    vertices = []
    for i in range(segments):
        angle = 2 * math.pi * i / segments
        vertices.append((radius * math.cos(angle), 0, radius * math.sin(angle)))
        vertices.append((inner * math.cos(angle), 0, inner * math.sin(angle)))
    faces = []
    for i in range(segments):
        a, b = i * 2, i * 2 + 1
        c, d = ((i + 1) % segments) * 2, ((i + 1) % segments) * 2 + 1
        faces.append((a, b, d, c))
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    return add_object(bpy.data.objects.new(name, mesh), material)


def title_stack(p, body, size, z, max_width):
    """Yozuv: oldida oq qatlam, orqasida qizil qatlamlar: kamera siljiganda haqiqiy hajm ko'rinadi."""
    root = add_object(bpy.data.objects.new(f"{body[:8]}-root", None))
    root.location = (0, 0, z)
    layers = 7
    for depth in range(layers, -1, -1):
        if depth == 0:
            material = flat_material("title-front", p["colors"]["text"])
        else:
            material = flat_material(f"title-depth-{depth}", shade(p["colors"]["primary"], 1.0 - depth * 0.09))
        layer = add_text(f"title-{depth}", body, size, 0, material, max_width)
        layer.location = (0, 0.08 * depth, 0)
        layer.parent = root
    return root


def build_text_promo(p, total, aspect):
    """Kinematik kirish: zarralar, hajmli yozuv, zarba to'lqini, yorug'lik o'tishi, kamera silkinishi. Vaqtlar davomiylikning ulushlari."""
    fps = bpy.context.scene.render.fps
    rng = random.Random(7)
    half_w = 4.0 * max(1.0, aspect)
    half_h = 4.0 * max(1.0, 1 / aspect) if aspect < 1 else 4.0
    if aspect < 1:
        half_w, half_h = 4.0, 4.0 / aspect
    hit = total * 0.2
    title_z = 0.9
    add_lights(p)

    # Orqa fonda yumshoq porlash (bir necha shaffof doira)
    halo_mix = []
    steps = 18
    for index in range(steps):
        scale = 3.8 - 3.2 * index / (steps - 1)
        alpha = 0.028
        material, mix = fade_material(f"halo{index}", p["colors"]["primary"], 0.0)
        halo = disc(f"halo{index}", scale, material, 96)
        halo.location = (0, 0.9, title_z)
        key_alpha(mix, 1, 0.0)
        key_alpha(mix, hit * 0.8, 0.0)
        key_alpha(mix, hit + 4, alpha * 1.8)
        key_alpha(mix, total * 0.5, alpha)
        key_alpha(mix, total * 0.9, alpha * 0.8)
        key(halo, "scale", 1, (0.6, 0.6, 0.6))
        key(halo, "scale", hit, (0.6, 0.6, 0.6))
        key(halo, "scale", hit + 6, (1.25, 1.25, 1.25))
        key(halo, "scale", total, (1.0, 1.0, 1.0))
        halo_mix.append(mix)

    # Zarralar: sekin ko'tarilib, miltillaydi
    particle_materials = [
        flat_material("pt-accent", p["colors"]["accent"]),
        flat_material("pt-primary", p["colors"]["primary"]),
        flat_material("pt-white", "#ffffff"),
    ]
    for index in range(70):
        radius = rng.uniform(0.03, 0.11)
        particle = disc(f"pt{index}", radius, particle_materials[index % 3], 12)
        x = rng.uniform(-half_w, half_w)
        z = rng.uniform(-half_h, half_h)
        y = rng.uniform(0.4, 3.5)
        rise = rng.uniform(0.8, 2.6)
        sway = rng.uniform(-0.5, 0.5)
        born = rng.uniform(0.0, 0.25) * total
        particle.location = (x, y, z)
        key(particle, "scale", 1, (0, 0, 0))
        key(particle, "scale", born + 1, (0, 0, 0))
        key(particle, "scale", born + total * 0.08, (1, 1, 1))
        key(particle, "scale", total * 0.9, (1, 1, 1))
        key(particle, "scale", total, (0, 0, 0))
        key(particle, "location", 1, (x, y, z))
        key(particle, "location", total, (x + sway, y, z + rise))

    # Logo (bo'lsa)
    if p["logo_path"]:
        mark, _, _ = image_plane("logo", p["logo_path"], 1.5, "logo")
        mark.location = (0, -0.1, (2.6 if aspect > 1.05 else 3.2) + 1.6)
        pop_in(mark, total * 0.08, total * 0.22, 0.4)

    # Sarlavha: hajmli, zarba paytida sakrab chiqadi
    if p["headline"].strip():
        title = title_stack(p, p["headline"], 1.5, title_z, 6.6)
        pop_overshoot(title, total * 0.12, hit, 1.2)

    # Zarba to'lqini: markazdan kengayadigan halqa
    ring_material, ring_mix = fade_material("shock", p["colors"]["accent"], 0.0)
    shock = ring("shock", 1.0, 0.07, ring_material)
    shock.location = (0, -0.3, title_z)
    key(shock, "scale", 1, (0.1, 0.1, 0.1))
    key(shock, "scale", hit, (0.1, 0.1, 0.1))
    key(shock, "scale", hit + fps * 0.9, (9, 9, 9))
    key_alpha(ring_mix, 1, 0.0)
    key_alpha(ring_mix, hit, 0.95)
    key_alpha(ring_mix, hit + fps * 0.9, 0.0)

    # Qizil chiziq: chapdan-o'ngga chiziladi
    bar = rounded_card(1.0, 0.12, flat_material("bar", p["colors"]["primary"]))
    bar.scale = (6.0, 1, 0.09)
    bar.location = (0, -0.1, -0.35)
    key(bar, "scale", 1, (0.01, 1, 0.09))
    key(bar, "scale", total * 0.24, (0.01, 1, 0.09))
    key(bar, "scale", total * 0.4, (6.0, 1, 0.09))

    # Yorug'lik o'tishi: yumshoq qiya yo'l, yozuv ustidan o'tadi
    sweep = add_object(bpy.data.objects.new("sweep", None))
    sweep.rotation_euler = (0, math.radians(18), 0)
    for index, (width, alpha) in enumerate(((0.12, 0.3), (0.4, 0.14), (0.9, 0.07), (1.6, 0.04))):
        material, _ = fade_material(f"sweep{index}", "#ffffff", alpha)
        strip = add_object(bpy.data.objects.new(f"sweep{index}", bpy.data.meshes.new(f"sweep{index}")), material)
        strip.data.from_pydata([(-width / 2, 0, -9), (width / 2, 0, -9), (width / 2, 0, 9), (-width / 2, 0, 9)], [], [(0, 1, 2, 3)])
        strip.data.update()
        strip.parent = sweep
    sweep.location = (-half_w - 3, -0.6, title_z)
    key(sweep, "location", 1, (-half_w - 3, -0.6, title_z))
    key(sweep, "location", total * 0.4, (-half_w - 3, -0.6, title_z))
    key(sweep, "location", total * 0.54, (half_w + 3, -0.6, title_z))

    if p["subtitle"].strip():
        subtitle = add_text("subtitle", p["subtitle"], 0.62, -1.4, flat_material("sub", p["colors"]["accent"]), 6.4)
        pop_overshoot(subtitle, total * 0.5, total * 0.6, 0.4)

    # Qora parda: boshida ochiladi, oxirida yopiladi
    cover_material, cover_mix = fade_material("cover", "#000000", 1.0)
    distance = 8 * (max(1, aspect, 1 / aspect)) / 0.72
    cover = disc("cover", 60, cover_material, 8)
    cover.location = (0, -distance * 0.8, 0)
    key_alpha(cover_mix, 1, 1.0)
    key_alpha(cover_mix, total * 0.07, 0.0)
    key_alpha(cover_mix, total * 0.9, 0.0)
    key_alpha(cover_mix, total, 1.0)


def camera_shake(camera, frame, strength):
    """Zarba paytida kamera qisqa titraydi (faqat x va z)."""
    base = camera.location.copy()
    offsets = ((0, 0, 0), (strength, 0, strength * 0.7), (-strength * 0.8, 0, -strength * 0.5), (strength * 0.5, 0, strength * 0.3), (-strength * 0.2, 0, 0), (0, 0, 0))
    for step, (dx, _, dz) in enumerate(offsets):
        camera.location = (base.x + dx, base.y, base.z + dz)
        camera.keyframe_insert(data_path="location", index=0, frame=max(1, round(frame + step * 2)))
        camera.keyframe_insert(data_path="location", index=2, frame=max(1, round(frame + step * 2)))
    camera.location = base


def setup_cycles(scene, samples, use_gpu):
    """Cycles: sifatli yorug'lik. GPU bo'lsa (render server), mavjud GPU yoqiladi; topilmasa, CPU'da davom etadi va shu yoziladi."""
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.samples = samples
    cycles.use_denoising = True
    cycles.device = "CPU"
    if not use_gpu:
        return
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            preferences.compute_device_type = backend
        except TypeError:
            continue
        preferences.refresh_devices() if hasattr(preferences, "refresh_devices") else preferences.get_devices()
        devices = [d for d in preferences.devices if d.type == backend]
        if devices:
            for device in devices:
                device.use = True
            cycles.device = "GPU"
            print(f"EDITORA_DEVICE {backend} {len(devices)}", flush=True)
            return
    print("EDITORA_DEVICE CPU 0", flush=True)


def build_scene(p):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    long_side, short_side = max(RATIOS[p["ratio"]]), min(RATIOS[p["ratio"]])
    short_px = RESOLUTIONS[p["resolution"]]
    long_px = round(short_px * long_side / short_side / 2) * 2
    wide = RATIOS[p["ratio"]][0] >= RATIOS[p["ratio"]][1]
    scene.render.resolution_x = long_px if wide else short_px
    scene.render.resolution_y = short_px if wide else long_px
    scene.render.resolution_percentage = 100
    scene.render.fps = p["fps"]
    scene.frame_start = 1
    scene.frame_end = p["duration"] * p["fps"]
    total = scene.frame_end

    if p["template"] == "video-fx":
        # Faqat effekt qatlami chiziladi (shaffof fon); foydalanuvchi videosi ustiga FFmpeg qo'yadi
        scene.render.film_transparent = True
    if p["engine"] == "cycles":
        setup_cycles(scene, p["samples"], p["gpu"])
    else:
        scene.render.engine = "BLENDER_EEVEE"
        scene.eevee.taa_render_samples = 16  # kuchsiz kompyuter uchun
    scene.view_settings.view_transform = "Standard"

    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = linear_rgba(p["colors"]["background"])
    background.inputs["Strength"].default_value = 1.0

    # Kamera: kadrning qisqa tomoni 8 birlik, biroz yaqinlashadi
    camera_data = bpy.data.cameras.new("camera")
    camera_data.lens = 50
    camera_data.sensor_width = 36
    camera_data.sensor_fit = "AUTO"
    camera = add_object(bpy.data.objects.new("camera", camera_data))
    distance = 8 * (long_side / short_side) / 0.72
    camera.rotation_euler = (math.radians(90), 0, 0)
    move = "static" if p["template"] == "video-fx" else p["camera"]
    if move == "orbit":
        # Kamera markaz atrofida sekin aylanadi
        pivot = add_object(bpy.data.objects.new("pivot", None))
        camera.parent = pivot
        camera.location = (0, -distance, 0)
        key(pivot, "rotation_euler", 1, (0, 0, math.radians(-16)))
        key(pivot, "rotation_euler", total, (0, 0, math.radians(16)))
    else:
        key(camera, "location", 1, (0, -distance, 0))
        key(camera, "location", total, (0, -distance * (0.9 if move == "push" else 1.0), 0))
    scene.camera = camera

    template = p["template"]
    if template == "product-spin":
        build_product(p, total)
    elif template == "video-fx":
        build_video_fx(p, total, long_side / short_side if wide else short_side / long_side)
        camera_shake(camera, total * 0.18, 0.1)
    elif template == "text-promo":
        build_text_promo(p, total, long_side / short_side if wide else short_side / long_side)
        camera_shake(camera, total * 0.2, 0.16)
    else:
        build_logo_reveal(p, total)


def build_video_fx(p, total, aspect):
    """Tayyor video ustiga qo'yiladigan 3D effekt qatlami: zarralar, yorug'lik o'tishi, hajmli sarlavha, zarba to'lqini.
    Fon shaffof: video o'zi ko'rinib turadi, effektlar uning ustida."""
    fps = bpy.context.scene.render.fps
    rng = random.Random(11)
    if aspect >= 1:
        half_w, half_h = 4.0 * aspect, 4.0
    else:
        half_w, half_h = 4.0, 4.0 / aspect
    hit = total * 0.18
    title_z = -half_h * 0.42
    add_lights(p)

    # Zarralar: butun kadr bo'ylab sekin ko'tariladi
    particle_materials = [
        flat_material("pt-accent", p["colors"]["accent"]),
        flat_material("pt-primary", p["colors"]["primary"]),
        flat_material("pt-white", "#ffffff"),
    ]
    for index in range(48):
        radius = rng.uniform(0.025, 0.08)
        particle = disc(f"pt{index}", radius, particle_materials[index % 3], 12)
        x = rng.uniform(-half_w, half_w)
        z = rng.uniform(-half_h, half_h)
        y = rng.uniform(0.2, 2.5)
        rise = rng.uniform(0.8, 2.4)
        born = rng.uniform(0.0, 0.3) * total
        particle.location = (x, y, z)
        key(particle, "scale", 1, (0, 0, 0))
        key(particle, "scale", born + 1, (0, 0, 0))
        key(particle, "scale", born + total * 0.08, (1, 1, 1))
        key(particle, "scale", total * 0.9, (1, 1, 1))
        key(particle, "scale", total, (0, 0, 0))
        key(particle, "location", 1, (x, y, z))
        key(particle, "location", total, (x + rng.uniform(-0.4, 0.4), y, z + rise))

    # Yorug'lik o'tishi: video ustidan qiya nur o'tadi
    sweep = add_object(bpy.data.objects.new("sweep", None))
    sweep.rotation_euler = (0, math.radians(20), 0)
    for index, (width, alpha) in enumerate(((0.15, 0.32), (0.5, 0.14), (1.1, 0.06))):
        material, _ = fade_material(f"sweep{index}", "#ffffff", alpha)
        strip = add_object(bpy.data.objects.new(f"sweep{index}", bpy.data.meshes.new(f"sweep{index}")), material)
        strip.data.from_pydata([(-width / 2, 0, -half_h * 2.5), (width / 2, 0, -half_h * 2.5), (width / 2, 0, half_h * 2.5), (-width / 2, 0, half_h * 2.5)], [], [(0, 1, 2, 3)])
        strip.data.update()
        strip.parent = sweep
    key(sweep, "location", 1, (-half_w - 3, -0.6, 0))
    key(sweep, "location", total * 0.06, (-half_w - 3, -0.6, 0))
    key(sweep, "location", total * 0.3, (half_w + 3, -0.6, 0))

    # Zarba to'lqini: sarlavha chiqqan paytda kengayadi
    ring_material, ring_mix = fade_material("shock", p["colors"]["accent"], 0.0)
    shock = ring("shock", 1.0, 0.06, ring_material)
    shock.location = (0, -0.3, title_z)
    key(shock, "scale", 1, (0.1, 0.1, 0.1))
    key(shock, "scale", hit, (0.1, 0.1, 0.1))
    key(shock, "scale", hit + fps * 0.9, (8, 8, 8))
    key_alpha(ring_mix, 1, 0.0)
    key_alpha(ring_mix, hit, 0.9)
    key_alpha(ring_mix, hit + fps * 0.9, 0.0)

    # Sarlavha: hajmli, pastki uchdan birida sakrab chiqadi
    if p["headline"].strip():
        title = title_stack(p, p["headline"], 1.1, title_z, half_w * 1.6)
        pop_overshoot(title, total * 0.08, hit, 0.8)

    # Chiziq va shior sarlavha ostida
    bar = rounded_card(1.0, 0.12, flat_material("bar", p["colors"]["primary"]))
    bar_z = title_z - 0.95
    bar.location = (0, -0.1, bar_z)
    key(bar, "scale", 1, (0.01, 1, 0.07))
    key(bar, "scale", total * 0.22, (0.01, 1, 0.07))
    key(bar, "scale", total * 0.36, (min(5.0, half_w * 1.3), 1, 0.07))
    if p["subtitle"].strip():
        subtitle = add_text("subtitle", p["subtitle"], 0.5, bar_z - 0.6, flat_material("sub", p["colors"]["accent"]), half_w * 1.6)
        pop_overshoot(subtitle, total * 0.3, total * 0.42, 0.3)

    # Logo (bo'lsa): yuqori o'ng burchakda
    if p["logo_path"]:
        mark, _, _ = image_plane("logo", p["logo_path"], 1.2, "logo")
        mark.location = (half_w - 1.0, -0.1, half_h - 0.9)
        pop_in(mark, total * 0.04, total * 0.16, 0.3)


def build_logo_reveal(p, total):
    add_lights(p)
    metallic, roughness = MATERIALS[p["material"]]
    card = rounded_card(3.0, 0.5, surface_material("card", p["colors"]["primary"], metallic, roughness))
    card.location = (0, 0, 0.9)

    text_material = flat_material("text", p["colors"]["text"])
    if p["logo_path"]:
        mark, _, _ = image_plane("logo", p["logo_path"], 2.2, "logo")
        mark.location = (0, -0.27, 0)
    else:
        words = p["headline"].split()
        letters = (words[0][0] + words[1][0]) if len(words) > 1 else (words[0][:2] if words else "E")
        mark = add_text("initials", letters.upper(), 1.4, 0, text_material, 2.2)
        mark.location = (0, -0.3, 0)
    mark.parent = card

    # Kartochka aylanib chiqadi
    appear = total * 0.42
    key(card, "rotation_euler", 1, (0, 0, math.radians(-180)))
    key(card, "rotation_euler", appear, (0, 0, 0))
    key(card, "rotation_euler", total, (0, 0, math.radians(12)))
    key(card, "scale", 1, (0.2, 0.2, 0.2))
    key(card, "scale", appear * 0.8, (1.08, 1.08, 1.08))
    key(card, "scale", appear, (1, 1, 1))

    if p["headline"].strip():
        title = add_text("title", p["headline"], 1.0, -1.7, text_material, 6.4)
        pop_in(title, total * 0.45, total * 0.62, 0.5)
    if p["subtitle"].strip():
        subtitle = add_text("subtitle", p["subtitle"], 0.48, -2.8, flat_material("sub", p["colors"]["accent"]), 6.2)
        pop_in(subtitle, total * 0.6, total * 0.78, 0.35)


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    params_path, output = args[0], os.path.abspath(args[1])
    still = "--still" in args[2:]

    try:
        params = load_params(params_path)
    except (ParamError, ValueError, OSError) as error:
        print(f"EDITORA_ERROR {error}", flush=True)
        sys.exit(2)

    build_scene(params)
    scene = bpy.context.scene
    scene.render.filepath = output

    if still:
        frame_arg = next((a for a in args[2:] if a.startswith("--frame=")), None)
        scene.frame_set(int(frame_arg.split("=")[1]) if frame_arg else round(scene.frame_end * 0.9))
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        started = time.monotonic()
        bpy.ops.render.render(write_still=True)
        print(f"EDITORA_PROGRESS 1 1 {time.monotonic() - started:.1f}", flush=True)
    elif params["template"] == "video-fx":
        # Shaffof PNG kadrlar: server ularni foydalanuvchi videosi ustiga qo'yadi
        image_settings = scene.render.image_settings
        if hasattr(image_settings, "media_type"):
            image_settings.media_type = "IMAGE"
        image_settings.file_format = "PNG"
        image_settings.color_mode = "RGBA"
        os.makedirs(output, exist_ok=True)
        scene.render.filepath = os.path.join(output, "f_")
        scene.render.use_file_extension = True
        total = scene.frame_end
        started = time.monotonic()

        def report_frames(current_scene, *_):
            print(f"EDITORA_PROGRESS {current_scene.frame_current} {total} {time.monotonic() - started:.1f}", flush=True)

        bpy.app.handlers.render_post.append(report_frames)
        bpy.ops.render.render(animation=True)
    else:
        image_settings = scene.render.image_settings
        image_settings.media_type = "VIDEO"
        image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "MPEG4"
        scene.render.ffmpeg.codec = "H264"
        scene.render.ffmpeg.constant_rate_factor = "HIGH"
        scene.render.ffmpeg.audio_codec = "NONE"
        scene.render.use_file_extension = False
        total = scene.frame_end
        started = time.monotonic()

        def report(current_scene, *_):
            print(f"EDITORA_PROGRESS {current_scene.frame_current} {total} {time.monotonic() - started:.1f}", flush=True)

        bpy.app.handlers.render_post.append(report)
        bpy.ops.render.render(animation=True)

    print("EDITORA_DONE", flush=True)


main()
