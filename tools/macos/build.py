"""Build a universal Toda.app and a macOS Installer product, never deploy."""
import argparse
import hashlib
import json
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

from pack_runtime import bundle_python, universal

SRC = Path(__file__).resolve().parent
ROOT = SRC.parents[1]
sys.path.insert(0, str(SRC.parent))
from publish_toda import MAX_SIZE, VERSION, runtime
from build_notch_notify import write_icon

VERSION_INFO = json.loads((ROOT / 'release.json').read_bytes())
VERSION_NO = VERSION_INFO['version']
APP_ID = 'local.toda.desktop'


def run(*args, **kwargs):
    return subprocess.run(args, check=True, **kwargs)


def compile_swift(work, files, dest, check=False):
    binaries = []
    for arch in ('arm64', 'x86_64'):
        binary = work / arch / dest.name
        binary.parent.mkdir(exist_ok=True)
        flags = ['-parse-as-library', '-D', 'VERIFY'] if check else ['-O']
        if dest.name == 'Toda' and not check:
            flags.append('-parse-as-library')
        run('swiftc', '-target', arch + '-apple-macosx13.0', '-swift-version', '5',
            *flags, *files, '-o', binary)
        binaries.append(binary)
    universal(binaries, dest)


def build(work, app, identity, check=False):
    def sign(path):
        # Ad hoc test builds have no team ID. Production signs every module with
        # the same Developer ID and keeps hardened runtime library validation.
        args = ['--options', 'runtime', '--timestamp'] if identity else ['--timestamp=none']
        run('codesign', '--force', '--sign', identity or '-', *args, path, capture_output=True)

    contents = app / 'Contents'
    mac = contents / 'MacOS'
    resources = contents / 'Resources'
    helpers = contents / 'Helpers'
    mac.mkdir(parents=True)
    helpers.mkdir()
    resources.mkdir()
    info = dict(CFBundleName='Toda', CFBundleDisplayName='Toda', CFBundleIdentifier=APP_ID + ('.check' if check else ''),
                CFBundleExecutable='Toda', CFBundlePackageType='APPL', CFBundleVersion=VERSION_NO,
                CFBundleShortVersionString=VERSION_NO, LSUIElement=True, LSMinimumSystemVersion='13.0',
                NSPrincipalClass='NSApplication', CFBundleIconFile='Toda.icns', NSHighResolutionCapable=True,
                CFBundleDevelopmentRegion='zh-Hans', NSAppTransportSecurity={'NSAllowsLocalNetworking':True})
    icon = write_icon(resources / 'Toda.icns')
    (contents / 'Info.plist').write_bytes(plistlib.dumps({**info, **icon}))
    # Use the same runtime allowlist as the portable build, never a pre-existing release ZIP.
    files = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT).decode().split('\0')
    for name in sorted(filter(runtime, files)):
        if name in ('tools/build_notch_notify.py', 'tools/notch_notify/main.swift',
                    'assets/notch/desktop-preview.jpg', 'assets/notch/icons/Toda.icns'):
            continue
        source = ROOT / name
        if source.is_symlink() or ROOT not in source.resolve().parents:
            raise ValueError("Unexpected symbolic link")
        dest = resources / 'Toda' / name
        dest.parent.mkdir(exist_ok=True, parents=True)
        shutil.copyfile(source, dest)
    for name in ('Surface.js', 'Surface.css', 'service.py'):
        shutil.copyfile(SRC / name, resources / name)

    notify = helpers / 'Notch Chat.app/Contents'
    (notify / 'MacOS').mkdir(parents=True)
    (notify / 'Resources').mkdir()
    shutil.copyfile(resources / 'Toda.icns', notify / 'Resources/Chat.icns')
    if icon:
        shutil.copyfile(resources / 'Assets.car', notify / 'Resources/Assets.car')
    (notify / 'Info.plist').write_bytes(plistlib.dumps(dict(
        CFBundleIdentifier='local.notch-preview.chat', CFBundleName='Notch Chat',
        CFBundleDisplayName='Notch Chat', CFBundleExecutable='NotchChat',
        CFBundleIconFile='Chat.icns', CFBundlePackageType='APPL', CFBundleVersion='1',
        LSUIElement=True, NSHighResolutionCapable=True, **icon)))
    compile_swift(work, [SRC.parent / 'notch_notify/main.swift'], notify / 'MacOS/NotchChat')
    sign(notify.parent)
    bundle_python(contents, sign)
    compile_swift(work, [SRC / 'main.swift', SRC / 'MenuActivity.swift', SRC / 'SummaryKey.swift'] + ([SRC / 'Verify.swift'] if check else []), mac / 'Toda', check)
    sign(app)
    run('codesign', '--verify', '--deep', '--strict', app)
    print(app, flush=True)


def package(work, app, identity, profile, preview=False):
    scripts = work / 'scripts'
    scripts.mkdir()
    shutil.copyfile(SRC / 'postinstall', scripts / 'postinstall')
    (scripts / 'postinstall').chmod(0o755)
    components = work / 'components.plist'
    components.write_bytes(plistlib.dumps([dict(RootRelativeBundlePath='Toda.app',
        BundleIsRelocatable=False, BundleHasStrictIdentifier=True,
        BundleIsVersionChecked=True, BundleOverwriteAction='upgrade')]))
    run('pkgbuild', '--root', app.parent, '--component-plist', components, '--scripts', scripts,
        '--install-location', '/Applications', '--identifier', APP_ID + '.pkg', '--version', VERSION_NO,
        '--ownership', 'recommended', work / 'Toda-component.pkg')
    suffix = '' if identity else '-local'
    tag = VERSION_NO
    if preview:
        suffix = ""
        tag += f"-preview.{VERSION_INFO['preview']}"
    filename = f'Toda-v{tag}-macOS{suffix}.pkg'
    product = work / filename
    output = ROOT / 'output' / filename
    output.parent.mkdir(exist_ok=True)
    if output.exists() and (identity or preview):
        raise SystemExit('A release package already exists. It was not replaced.')
    opts = ['--sign', identity, '--timestamp'] if identity else []
    artwork = work / 'artwork'
    artwork.mkdir()
    run('sips', '-Z', '96', ROOT / 'assets/notch/icons/Toda.icon/Assets/Toda.png', '--out', artwork / 'Toda.png',
        stdout=subprocess.DEVNULL)
    run('productbuild', '--distribution', SRC / 'Distribution.xml', '--resources', artwork,
        '--package-path', work, *opts, product)
    from verify_pkg import verify
    verify(product, VERSION_NO)
    if identity:
        run('xcrun', 'notarytool', 'submit', product, '--keychain-profile', profile, '--wait')
        run('xcrun', 'stapler', 'staple', product)
        run('xcrun', 'stapler', 'validate', product)
        run('spctl', '--assess', '--type', 'install', product)
    if product.stat().st_size > MAX_SIZE:
        raise SystemExit('Package exceeds 512 MiB.')
    product.replace(output)
    # The Finder badge is local metadata. Installer reads the bundled artwork.
    if not identity and not preview:
        run('swift', SRC / 'PackageIcon.swift', app / 'Contents/Resources/Toda.icns', output)
    with output.open('rb') as f:
        print(output, output.stat().st_size, hashlib.file_digest(f, 'sha256').hexdigest())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--check', action='store_true', help='Isolated AppKit / WebKit tests')
    modes.add_argument('--pkg', action='store_true', help='Unsigned local test installer')
    modes.add_argument('--preview', action='store_true', help='Clearly labeled, unnotarized prerelease')
    modes.add_argument('--release', action='store_true', help='Sign and submit the package for notarization')
    parser.add_argument('--app-identity')
    parser.add_argument('--installer-identity')
    parser.add_argument('--notary-profile')
    args = parser.parse_args()
    if not VERSION.fullmatch(VERSION_NO):
        parser.error('Invalid version.')
    if args.preview and not (type(VERSION_INFO.get("preview")) is int and VERSION_INFO["preview"] > 0):
        parser.error("An explicit preview number is required.")
    if args.release and "preview" in VERSION_INFO:
        parser.error("Remove preview from the manifest before a production release.")
    signing = (args.app_identity, args.installer_identity, args.notary_profile)
    if args.release and not all(signing):
        parser.error('Provide both Developer ID identities and the Keychain profile name.')
    if not args.release and any(signing):
        parser.error('Signing requires --release.')
    (ROOT / '.build').mkdir(exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix='mac-surface-', dir=ROOT / '.build'))
    app = work / 'root/Toda.app'
    build(work, app, args.app_identity, args.check)
    if args.pkg or args.preview or args.release:
        package(work, app, args.installer_identity, args.notary_profile, args.preview)
    if args.check:
        with tempfile.TemporaryDirectory(dir=work) as home:
            env = dict(HOME=home, TMPDIR=home, LANG='zh_CN.UTF-8', PATH='/usr/bin:/bin:/usr/sbin:/sbin',
                       TODA_RELEASE_REPOSITORY='')
            result = run(app / 'Contents/MacOS/Toda', env=env, cwd=home, timeout=48,
                         stdout=subprocess.PIPE, text=True)
            print(result.stdout)
            if 'PASS native surface' not in result.stdout:
                raise SystemExit('macOS panel checks failed')
            # An older build's saved opt-out is a completed setup, too.
            profile = Path(home) / 'returning'
            profile.mkdir()
            (profile / 'connections.json').write_text(json.dumps(dict(
                version='older-build', revision='a'*32, language='zh',
                usage=[], progress=[], since={}, codexTasks=False)))
            result = run(app / 'Contents/MacOS/Toda', '--verify-returning',
                         env=dict(env, TODA_USAGE_DIR=str(profile)), cwd=home,
                         timeout=15, stdout=subprocess.PIPE, text=True)
            print(result.stdout)
            if 'PASS returning user' not in result.stdout:
                raise SystemExit('macOS returning user check failed')


if __name__ == '__main__':
    main()
