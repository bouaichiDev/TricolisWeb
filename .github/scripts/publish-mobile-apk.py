import fcntl
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile


def replace_file(destination, write):
    with NamedTemporaryFile(dir=destination.parent, delete=False) as target:
        temporary = Path(target.name)
        try:
            write(target)
            target.flush()
            temporary.chmod(0o644)
            temporary.replace(destination)
        finally:
            temporary.unlink(missing_ok=True)


source, version, build_number = sys.argv[1:]
os.umask(0o022)
storage = Path("/var/www/tricolisba/storage/app")
manifest = storage / "private/mobile-app/releases.json"
apk = storage / "public/mobile-app" / Path(source).name
manifest.parent.mkdir(parents=True, exist_ok=True)
apk.parent.mkdir(parents=True, exist_ok=True)
with manifest.with_suffix(".lock").open("a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    releases = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else []
    if not isinstance(releases, list):
        raise ValueError("Le manifeste Android doit être une liste.")

    def copy_apk(target):
        with open(source, "rb") as signed:
            shutil.copyfileobj(signed, target)

    replace_file(apk, copy_apk)
    label = f"{version} ({build_number})"
    releases = [
        {
            "version": label,
            "releasedAt": datetime.now(timezone.utc).date().isoformat(),
            "url": f"https://tricolisba.bouaichibadr.com/storage/mobile-app/{apk.name}",
        },
        *(row for row in releases if isinstance(row, dict) and row.get("version") != label),
    ]
    content = json.dumps(releases, ensure_ascii=False, indent=2) + "\n"
    replace_file(manifest, lambda target: target.write(content.encode("utf-8")))
    print(f"APK Tricolis {label} publié.")
