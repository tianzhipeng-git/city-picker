#!/usr/bin/env python3
"""
Pack AI-generated 2x2 Civ VI 2.5D miniature sprite sheets into a transparent WebP atlas,
emit TypeScript manifest (`civSpriteManifest.ts`), and render a dark-slate QA contact sheet.

Usage:
  uv run --with pillow --with numpy python3 scripts/pack_civ_sprites.py \
    --config /path/to/sheets.json \
    --out-webp frontend/public/civ-assets/civ-sprites.webp \
    --out-ts frontend/src/components/civ/civSpriteManifest.ts \
    --contact-sheet /path/to/contact_sheet.png
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


@dataclass
class SpriteSpec:
    sprite_id: str
    max_size: int
    anchor_x: float
    anchor_y: float


@dataclass
class PackedSprite:
    spec: SpriteSpec
    img: Image.Image
    x: int = 0
    y: int = 0


def sample_border_bg(rgb: np.ndarray) -> np.ndarray:
    """Estimate flat background RGB from the outer 6px frame of a quadrant."""
    h, w, _ = rgb.shape
    m = max(2, min(6, h // 20, w // 20))
    strips = [
        rgb[:m, :, :].reshape(-1, 3),
        rgb[h - m :, :, :].reshape(-1, 3),
        rgb[:, :m, :].reshape(-1, 3),
        rgb[:, w - m :, :].reshape(-1, 3),
    ]
    border = np.concatenate(strips, axis=0)
    return np.median(border, axis=0).astype(np.float32)


def is_magenta_bg(bg: np.ndarray) -> bool:
    return bool(bg[0] > 165 and bg[2] > 165 and bg[1] < 110)


def is_green_bg(bg: np.ndarray) -> bool:
    return bool(bg[1] > 165 and bg[0] < 110 and bg[2] < 110)


def remove_background(quad: Image.Image, tolerance: float = 72.0) -> Image.Image:
    """Corner/border flood-fill + chroma spill suppression for razor-clean alpha."""
    rgba = np.array(quad.convert("RGBA"), dtype=np.uint8)
    rgb = rgba[:, :, :3].astype(np.float32)
    h, w, _ = rgb.shape
    bg = sample_border_bg(rgb)

    diff = np.linalg.norm(rgb - bg[None, None, :], axis=2)
    magenta = is_magenta_bg(bg)
    green = is_green_bg(bg)

    if magenta:
        # Magenta dominance: high R & B relative to G (red roofs have low B -> negative chroma)
        chroma = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1]
        bg_candidate = (diff < tolerance) | ((chroma > 52.0) & (diff < tolerance * 1.85))
        # Also catch narrow JPEG-compressed interior magenta slits (bridge cables, bamboo stalks, crane lattice)
        hole_candidate = (
            ((chroma > 46.0) & (diff < tolerance * 2.15))
            | ((chroma > 34.0) & (rgb[:, :, 0] > 95.0) & (rgb[:, :, 2] > 95.0) & (rgb[:, :, 1] < 95.0))
        )
    elif green:
        chroma = rgb[:, :, 1] - np.maximum(rgb[:, :, 0], rgb[:, :, 2])
        bg_candidate = (diff < tolerance) | ((chroma > 65.0) & (diff < tolerance * 1.65))
        hole_candidate = (diff < tolerance * 0.58) & (chroma > 85.0)
    else:
        bg_candidate = diff < tolerance * 0.72
        hole_candidate = diff < tolerance * 0.35

    # 1. BFS flood-fill from all 4 outer edges through bg_candidate pixels
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and bg_candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    # Also clear obvious interior background holes (e.g. under bridge arches / between branches)
    bg_mask = visited | hole_candidate

    # 2. Compute smooth anti-aliased alpha along the 2px boundary of bg_mask
    alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)

    # Dilate bg_mask by 2px to locate silhouette edge pixels
    pad = np.pad(bg_mask, 2, mode="constant", constant_values=True)
    near_bg = (
        pad[1 : h + 1, 2 : w + 2]
        | pad[3 : h + 3, 2 : w + 2]
        | pad[2 : h + 2, 1 : w + 1]
        | pad[2 : h + 2, 3 : w + 3]
        | pad[1 : h + 1, 1 : w + 1]
        | pad[1 : h + 1, 3 : w + 3]
        | pad[3 : h + 3, 1 : w + 1]
        | pad[3 : h + 3, 3 : w + 3]
    )
    edge_ring = near_bg & (~bg_mask)

    if magenta:
        chroma = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1]
        # Feather pixels along edge that still have magenta tint
        soft = np.clip(1.0 - (chroma - 6.0) / 56.0, 0.0, 1.0)
        alpha = np.where(edge_ring & (chroma > 6.0), soft * 255.0, alpha)
        # Defringe / despill magenta across edge band AND any interior JPEG magenta bleed
        pad2 = np.pad(bg_mask | edge_ring, 1, mode="constant", constant_values=True)
        ring2 = (
            pad2[0:h, 1 : w + 1]
            | pad2[2 : h + 2, 1 : w + 1]
            | pad2[1 : h + 1, 0:w]
            | pad2[1 : h + 1, 2 : w + 2]
        ) & (~bg_mask)
        spill = np.maximum(0.0, chroma)
        fix = ((edge_ring | ring2) & (spill > 4.0)) | ((~bg_mask) & (spill > 18.0))
        rgb[:, :, 0] = np.where(fix, np.maximum(0.0, rgb[:, :, 0] - spill * 0.92), rgb[:, :, 0])
        rgb[:, :, 2] = np.where(fix, np.maximum(0.0, rgb[:, :, 2] - spill * 0.98), rgb[:, :, 2])
        # Slightly darken very faint edge pixels to avoid bright halo on dark map
        rgb[edge_ring] = rgb[edge_ring] * np.clip(alpha[edge_ring, None] / 255.0 + 0.15, 0.35, 1.0)
    elif green:
        chroma = rgb[:, :, 1] - np.maximum(rgb[:, :, 0], rgb[:, :, 2])
        soft = np.clip(1.0 - (chroma - 10.0) / 70.0, 0.0, 1.0)
        alpha = np.where(edge_ring & (chroma > 10.0), soft * 255.0, alpha)
        spill = np.maximum(0.0, chroma)
        fix = edge_ring & (spill > 6.0)
        rgb[:, :, 1] = np.where(fix, rgb[:, :, 1] - spill * 0.9, rgb[:, :, 1])
    else:
        soft = np.clip((diff - tolerance * 0.45) / (tolerance * 0.45), 0.0, 1.0)
        alpha = np.where(edge_ring & (diff < tolerance * 0.95), soft * 255.0, alpha)

    # 3. Drop tiny disconnected dust specks (keep components >= 0.4% of foreground or >= 40 px)
    alpha = prune_small_components(alpha, min_pixels=48)

    out = np.zeros((h, w, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, mode="RGBA")


def prune_small_components(alpha: np.ndarray, min_pixels: int = 48) -> np.ndarray:
    """Keep main miniature islands and discard stray border dots/artifacts."""
    h, w = alpha.shape
    solid = alpha > 24
    seen = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []

    for y in range(h):
        for x in range(w):
            if solid[y, x] and not seen[y, x]:
                stack = [(y, x)]
                seen[y, x] = True
                pts: list[tuple[int, int]] = []
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                        if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                comps.append(pts)

    if not comps:
        return alpha

    largest = max(len(c) for c in comps)
    keep_thresh = max(min_pixels, int(largest * 0.015))
    keep = np.zeros((h, w), dtype=bool)
    for c in comps:
        if len(c) >= keep_thresh:
            for cy, cx in c:
                keep[cy, cx] = True

    # Preserve 1px soft halo touching kept components
    pad = np.pad(keep, 1, mode="constant", constant_values=False)
    keep_halo = (
        keep
        | pad[0:h, 1 : w + 1]
        | pad[2 : h + 2, 1 : w + 1]
        | pad[1 : h + 1, 0:w]
        | pad[1 : h + 1, 2 : w + 2]
    )
    return np.where(keep_halo, alpha, 0.0)


def crop_and_resize(img: Image.Image, max_size: int) -> Image.Image:
    """Tight alpha crop with 2px transparent bleed margin and Lanczos retina downscale."""
    arr = np.array(img)
    ys, xs = np.where(arr[:, :, 3] > 16)
    if len(xs) == 0:
        raise ValueError("Sprite became completely transparent after background removal!")
    x0 = max(0, int(xs.min()) - 2)
    y0 = max(0, int(ys.min()) - 2)
    x1 = min(img.width, int(xs.max()) + 3)
    y1 = min(img.height, int(ys.max()) + 3)
    cropped = img.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    scale = min(1.0, max_size / max(cw, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    if nw != cw or nh != ch:
        cropped = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    return cropped


def pack_shelf(sprites: list[PackedSprite], padding: int = 4, max_width: int = 1536) -> tuple[int, int]:
    """Deterministic shelf bin packer (tallest first) for crisp tight WebP atlases."""
    ordered = sorted(sprites, key=lambda s: (-s.img.height, -s.img.width, s.spec.sprite_id))
    cursor_x = padding
    cursor_y = padding
    row_h = 0
    used_w = 0

    for item in ordered:
        w, h = item.img.size
        if cursor_x + w + padding > max_width and cursor_x > padding:
            cursor_x = padding
            cursor_y += row_h + padding
            row_h = 0
        item.x = cursor_x
        item.y = cursor_y
        cursor_x += w + padding
        row_h = max(row_h, h)
        used_w = max(used_w, cursor_x)

    atlas_w = ((used_w + 15) // 16) * 16
    atlas_h = ((cursor_y + row_h + padding + 15) // 16) * 16
    return atlas_w, atlas_h


def emit_manifest_ts(
    out_ts: Path,
    webp_public_url: str,
    atlas_w: int,
    atlas_h: int,
    sprites: list[PackedSprite],
) -> None:
    lines: list[str] = [
        "/** Auto-generated by scripts/pack_civ_sprites.py — do not edit by hand. */",
        "",
        "export interface CivSpriteRect {",
        "  x: number",
        "  y: number",
        "  w: number",
        "  h: number",
        "  anchorX: number",
        "  anchorY: number",
        "}",
        "",
        "export type CivSpriteId =",
    ]
    for item in sprites:
        lines.append(f'  | "{item.spec.sprite_id}"')
    lines.extend(
        [
            "",
            f'export const CIV_SPRITE_ATLAS_URL = "{webp_public_url}"',
            f"export const CIV_SPRITE_ATLAS_SIZE = {{ width: {atlas_w}, height: {atlas_h} }} as const",
            "",
            "export const CIV_SPRITE_RECTS: Record<CivSpriteId, CivSpriteRect> = {",
        ]
    )
    for item in sprites:
        w, h = item.img.size
        lines.append(
            f"  {item.spec.sprite_id}: {{ x: {item.x}, y: {item.y}, w: {w}, h: {h}, "
            f"anchorX: {item.spec.anchor_x:.2f}, anchorY: {item.spec.anchor_y:.2f} }},"
        )
    lines.append("}")
    lines.append("")
    out_ts.parent.mkdir(parents=True, exist_ok=True)
    out_ts.write_text("\n".join(lines), encoding="utf-8")


def emit_contact_sheet(out_path: Path, sprites: list[PackedSprite]) -> None:
    """Render every sprite over split dark-slate + grassland swatch for visual QA."""
    cols = 6
    cell_w, cell_h = 220, 235
    rows = (len(sprites) + cols - 1) // cols
    canvas = Image.new("RGBA", (cols * cell_w + 20, rows * cell_h + 20), (14, 23, 34, 255))
    draw = ImageDraw.Draw(canvas)

    for idx, item in enumerate(sprites):
        r, c = divmod(idx, cols)
        ox = 10 + c * cell_w
        oy = 10 + r * cell_h
        # Left half dark slate, right half Civ grassland so BOTH dark & light edges are audited
        draw.rectangle([ox + 4, oy + 4, ox + cell_w // 2, oy + cell_h - 32], fill=(18, 30, 44, 255))
        draw.rectangle([ox + cell_w // 2, oy + 4, ox + cell_w - 4, oy + cell_h - 32], fill=(95, 133, 77, 255))
        draw.rectangle([ox + 4, oy + 4, ox + cell_w - 4, oy + cell_h - 32], outline=(201, 164, 92, 160))

        sw, sh = item.img.size
        avail_w, avail_h = cell_w - 24, cell_h - 48
        scale = min(1.0, avail_w / sw, avail_h / sh)
        pw, ph = max(1, int(sw * scale)), max(1, int(sh * scale))
        preview = item.img.resize((pw, ph), Image.Resampling.LANCZOS) if scale < 1.0 else item.img
        px = ox + (cell_w - pw) // 2
        py = oy + 8 + (avail_h - ph) // 2
        canvas.alpha_composite(preview, (px, py))
        draw.text((ox + 10, oy + cell_h - 24), f"{item.spec.sprite_id} ({sw}x{sh})", fill=(239, 228, 198, 255))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(out_path, format="PNG")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack 2x2 Civ VI 2.5D sprite sheets into WebP atlas.")
    parser.add_argument("--config", required=True, type=Path)
    parser.add_argument("--out-webp", required=True, type=Path)
    parser.add_argument("--out-ts", required=True, type=Path)
    parser.add_argument("--public-url", default="/civ-assets/civ-sprites.webp")
    parser.add_argument("--contact-sheet", type=Path, default=None)
    parser.add_argument("--quality", type=int, default=88)
    args = parser.parse_args()

    cfg = json.loads(args.config.read_text(encoding="utf-8"))
    packed: list[PackedSprite] = []

    for sheet in cfg["sheets"]:
        sheet_img = Image.open(sheet["path"]).convert("RGBA")
        sw, sh = sheet_img.size
        tol = float(sheet.get("tolerance", 72.0))
        boxes = [
            (0, 0, sw // 2, sh // 2),
            (sw // 2, 0, sw, sh // 2),
            (0, sh // 2, sw // 2, sh),
            (sw // 2, sh // 2, sw, sh),
        ]
        for box, entry in zip(boxes, sheet["sprites"]):
            if not entry:
                continue
            spec = SpriteSpec(
                sprite_id=entry["id"],
                max_size=int(entry.get("maxSize", 176)),
                anchor_x=float(entry.get("anchorX", 0.5)),
                anchor_y=float(entry.get("anchorY", 0.8)),
            )
            quad = sheet_img.crop(box)
            clean = remove_background(quad, tolerance=float(entry.get("tolerance", tol)))
            trimmed = crop_and_resize(clean, spec.max_size)
            packed.append(PackedSprite(spec=spec, img=trimmed))

    atlas_w, atlas_h = pack_shelf(packed)
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))
    for item in packed:
        atlas.alpha_composite(item.img, (item.x, item.y))

    args.out_webp.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(args.out_webp, format="WEBP", quality=args.quality, method=6)
    emit_manifest_ts(args.out_ts, args.public_url, atlas_w, atlas_h, packed)

    if args.contact_sheet:
        emit_contact_sheet(args.contact_sheet, packed)

    size_kb = args.out_webp.stat().st_size / 1024
    print(f"Packed {len(packed)} sprites into {args.out_webp} ({atlas_w}x{atlas_h}, {size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
