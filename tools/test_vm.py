"""Run the same unit suite without adding native callback roots to the VM."""
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

# In a package with a native Link, Blood keeps C-visible functions reachable
# even from some pure tests. Native tests still use the full production link.
with TemporaryDirectory(prefix="visortube-vm-") as directory:
    root = Path(directory)
    source = Path("package.blood").read_text(encoding="utf-8").splitlines(True)
    manifest = [line for line in source if not line.lstrip().startswith("common: Link ")]
    if len(manifest) + 1 != len(source):
        raise SystemExit("Check the native Link in package.blood before running the VM suite.")
    (root / "package.blood").write_text("".join(manifest), encoding="utf-8")
    shutil.copyfile("package.lock", root / "package.lock")
    shutil.copytree("src", root / "src")
    compiler = shutil.which(os.environ.get("BLOOD", "blood"))
    if not compiler:
        raise SystemExit("Blood compiler not found.")
    subprocess.run([os.path.abspath(compiler), "test", "--engine", "vm"], cwd=root, check=True)
