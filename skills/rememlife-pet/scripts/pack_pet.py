"""Package one user-selected hatch-pet result for RememLife. No network or directory scans."""
import argparse
import io
import json
import os
import re
import stat
import tempfile
import zipfile
from pathlib import Path

LIMIT = 8 * 1024 * 1024


def read_regular(path, limit):
    original = path.lstat()
    if not stat.S_ISREG(original.st_mode) or not 0 < original.st_size <= limit:
        raise ValueError(f"Expected a regular file of at most {limit} bytes: {path.name}")
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    with os.fdopen(fd, "rb") as src:
        actual = os.fstat(src.fileno())
        if not stat.S_ISREG(actual.st_mode) or not os.path.samestat(actual, original):
            raise ValueError("Input changed")
        data = src.read(limit + 1)
        if len(data) != original.st_size:
            raise ValueError("Input size changed")
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pet-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    folder, output = args.pet_dir, args.output
    if folder.is_symlink() or not folder.is_dir() or output.suffix.lower() != ".zip":
        raise ValueError("Expected a pet folder and an explicit .zip destination")
    meta = read_regular(folder / "pet.json", 4096)
    manifest = json.loads(meta)
    if not isinstance(manifest, dict) or set(manifest) != {"id", "displayName", "description", "spritesheetPath"}:
        raise ValueError("Unexpected pet.json fields")
    sprite = manifest["spritesheetPath"]
    if not isinstance(sprite, str) or not re.fullmatch(r"[-_a-zA-Z0-9]+\.(?:png|webp)", sprite, re.I):
        raise ValueError("Expected a single local PNG/WebP filename")
    atlas = read_regular(folder / sprite, LIMIT)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as packed:
        packed.writestr("pet.json", meta)
        packed.writestr(sprite, atlas)
    if len(out.getbuffer()) > LIMIT:
        raise ValueError("ZIP is over 8 MiB")
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(dir=output.parent, prefix=".pet-", delete=False) as tmp:
            tmp_path = Path(tmp.name)
            tmp.write(out.getvalue())
        os.link(tmp_path, output)  # local atomic publish; don't overwrite anything already there
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
    print(output)


if __name__ == "__main__":
    main()
