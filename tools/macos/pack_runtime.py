"""Bundle a universal CPython and only its standard library. No user Python paths."""
import ast
from pathlib import Path
import shutil
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[2]
PYTHON = "3.13.18"
ARCHES = ("aarch64", "x86_64")
CACHE = ROOT / ".build/mac-python"


def universal(paths, destination):
    subprocess.run(["lipo", "-create", *paths, "-output", destination], check=True)
    if set(subprocess.check_output(["lipo", "-archs", destination], text=True).split()) != {"arm64", "x86_64"}:
        raise ValueError("Missing macOS architecture")


def runtime_config(source, prefix):
    # uv rewrites sysconfig's build-time variables to the local cache path.
    # Keep runtime values relocatable and omit compilation-only scratch paths.
    values = ast.literal_eval(ast.parse(source.read_text()).body[0].value)
    # A worktree may share uv's cache through a symlink. sysconfig can hold
    # either spelling of the installation directory, sometimes in one flag.
    prefixes = sorted({str(prefix), str(prefix.resolve())}, key=len, reverse=True)
    clean = {}
    for key, value in values.items():
        if isinstance(value, str):
            for path in prefixes:
                value = value.replace(path, "@TODA_PREFIX@")
        if "/private/var/folders/" not in str(value):
            clean[key] = value
    return ("import sys\n_vars = " + repr(clean) + "\n"
            "build_time_vars = {k: v.replace('@TODA_PREFIX@', sys.prefix) if isinstance(v, str) else v "
            "for k, v in _vars.items()}\n")


def bundle_python(contents, sign):
    # uv verifies release digests. This cache is local to the build, never on the user's PATH.
    names = [f"cpython-{PYTHON}-macos-{arch}-none" for arch in ARCHES]
    roots = [CACHE / name for name in names]
    if not all((path / "bin/python3.13").is_file() for path in roots):
        subprocess.run(["uv", "python", "install", "--no-config", "--no-bin",
                        "--install-dir", CACHE, *names], check=True)
    service = contents / "Helpers/TodaService"
    universal([d / "bin/python3.13" for d in roots], service)
    sign(service)
    libs = [d / "lib/python3.13" for d in roots]
    frameworks = contents / "Frameworks"
    frameworks.mkdir()
    for so in sorted((libs[0] / "lib-dynload").glob("*.so")):
        if so.name.startswith("_tkinter."):
            continue
        dst = frameworks / so.name
        universal([lib / "lib-dynload" / so.name for lib in libs], dst)
        sign(dst)
    private = contents / "Resources/Python"
    (private / "lib").mkdir(parents=True)
    shutil.copyfile(libs[0] / "LICENSE.txt", private / "LICENSE.txt")
    # Store rather than deflate to allow the encodings module to load before zlib.
    excluded = {"site-packages", "ensurepip", "test", "tests", "idlelib", "tkinter", "turtledemo"}
    with zipfile.ZipFile(private / "lib/python313.zip", "x") as archive:
        for source in sorted(libs[0].rglob("*.py")):
            name = source.relative_to(libs[0])
            if excluded.intersection(name.parts):
                continue
            if name.name == "_sysconfigdata__darwin_darwin.py":
                for arch, lib in zip(ARCHES, libs):
                    config = runtime_config(lib / name, lib.parents[1])
                    archive.writestr(f"_toda_config_{arch}.py", config)
                archive.writestr(str(name), "import os\nif os.uname().machine == 'arm64':\n"
                                 "    from _toda_config_aarch64 import *\nelse:\n"
                                 "    from _toda_config_x86_64 import *\n")
            else:
                if source.is_symlink() or source.read_bytes() != (libs[1] / name).read_bytes():
                    raise ValueError(f"Unexpected platform-specific source {name}")
                archive.write(source, str(name))
