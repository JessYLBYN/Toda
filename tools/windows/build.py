"""Build an unsigned Windows x64 test or preview MSI, never a release installer."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import uuid
import xml.etree.ElementTree as ET
from zipfile import ZipFile

SRC = Path(__file__).resolve().parent
ROOT = SRC.parents[1]
sys.path.insert(0, str(SRC.parent))
from publish_toda import runtime, VERSION, MAX_SIZE

PYTHON = ("https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
          "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964")
WEBVIEW = ("https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3595.46/"
           "microsoft.web.webview2.1.0.3595.46.nupkg",
           "f448c20859199ecd846a7d693710d143a8cd019ad1dcdc4cd6332d842d871054")
UPGRADE = uuid.UUID("660635c8-3f21-4c59-8280-a54ab56b1d51")
SUB = ET.SubElement


def fetch(spec, path):
    url, checksum = spec
    with urllib.request.urlopen(url, timeout=80) as response:
        body = response.read(32 * 1024 * 1024)
    if sha256(body).hexdigest() != checksum:
        raise ValueError("Package hash mismatch: " + path.name)
    path.write_bytes(body)


def stage(payload, python, sdk):
    (payload / "python").mkdir(parents=True)
    with ZipFile(python) as z:
        z.extractall(payload / "python")
    with ZipFile(sdk) as z:
        for name in ("lib/net462/Microsoft.Web.WebView2.Core.dll", "lib/net462/Microsoft.Web.WebView2.WinForms.dll",
                     "runtimes/win-x64/native/WebView2Loader.dll", "LICENSE.txt", "NOTICE.txt"):
            (payload / Path(name).name).write_bytes(z.read(name))
    names = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    for name in sorted(filter(runtime, names)):
        if name in ("tools/build_notch_notify.py", "tools/notch_notify/main.swift",
                    "assets/notch/desktop-preview.jpg", "assets/notch/icons/Toda.icns"):
            continue
        source = ROOT / name
        if source.is_symlink() or ROOT not in source.resolve().parents:
            raise ValueError("Unexpected symbolic link")
        dest = payload / "app" / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)
    for name in ("Surface.css", "Surface.js"):
        shutil.copyfile(SRC.parent / "macos" / name, payload / name)
    shutil.copyfile(SRC / "service.py", payload / "service.py")
    shutil.copyfile(ROOT / "assets/notch/icons/Toda.ico", payload / "Toda.ico")


def installer(payload, version, display):
    root = ET.Element("Wix", xmlns="http://schemas.microsoft.com/wix/2006/wi")
    product = SUB(root, "Product", Id="*", Name="Toda", Language="1033", Version=version,
                  Manufacturer="Toda", UpgradeCode=str(UPGRADE))
    SUB(product, "Package", InstallerVersion="500", Compressed="yes", InstallScope="perUser",
        InstallPrivileges="limited", Description=display)
    SUB(product, "MajorUpgrade", AllowSameVersionUpgrades="yes",
        DowngradeErrorMessage="A newer version of Toda is installed.")
    SUB(product, "MediaTemplate", EmbedCab="yes", CompressionLevel="none")
    osbuild = SUB(product, "Property", Id="TODABUILD", Secure="yes")
    SUB(osbuild, "RegistrySearch", Id="BuildNumber", Root="HKLM", Type="raw", Win64="yes",
        Key=r"SOFTWARE\Microsoft\Windows NT\CurrentVersion", Name="CurrentBuildNumber")
    SUB(product, "Condition", Message="Toda requires 64-bit Windows 10 or later.").text = (
        "Installed OR (VersionNT64 AND TODABUILD >= 10240)")
    SUB(product, "Icon", Id="Toda.ico", SourceFile=str(payload / "Toda.ico"))
    SUB(product, "Binary", Id="TodaSetupIcon", SourceFile=str(payload / "Toda.ico"))
    SUB(product, "Property", Id="ARPPRODUCTICON", Value="Toda.ico")
    SUB(product, "Property", Id="ARPURLINFOABOUT", Value="https://github.com/JessYLBYN/Toda")
    target = SUB(product, "Directory", Id="TARGETDIR", Name="SourceDir")
    home = SUB(target, "Directory", Id="LocalAppDataFolder")
    directory = SUB(home, "Directory", Id="INSTALLDIR", Name="Toda Desktop")
    SUB(target, "Directory", Id="ProgramMenuFolder")
    feature = SUB(product, "Feature", Id="Desktop", Title="Toda", Level="1")
    folders = {payload: directory}
    for i, path in enumerate(sorted(payload.rglob("*"))):
        parent = folders[path.parent]
        if path.is_dir():
            folders[path] = SUB(parent,"Directory",Id=f"D{i}",Name=path.name)
            continue
        rel = path.relative_to(payload).as_posix()
        guid = uuid.uuid5(UPGRADE, rel.lower())
        comp = SUB(parent, "Component", Id=f"C{i}", Guid=str(guid), Win64="yes")
        SUB(feature, "ComponentRef", Id=f"C{i}")
        # Use per-user registry key paths for the per-user install location.
        SUB(comp, "RegistryValue", Root="HKCU", Key="Software\\Toda\\Installer", Name=guid.hex,
            Type="integer", Value="1", KeyPath="yes")
        SUB(comp, "File", Id="Launcher" if rel == "Toda.exe" else f"F{i}", Name=path.name, Source=str(path))
        if rel == "Toda.exe":
            SUB(comp, "Shortcut", Id="StartToda", Directory="ProgramMenuFolder", Name="Toda",
                Target="[#Launcher]", WorkingDirectory="INSTALLDIR", Icon="Toda.ico", Advertise="no")
            launcher = comp
    for n, folder in enumerate(folders.values()):
        SUB(launcher,"RemoveFolder",Id=f"Remove{n}",Directory=folder.get("Id"),On="uninstall")
    # Give interactive installs a clear destination and launch once on success. Silent installs stay silent.
    SUB(product, "CustomAction", Id="LaunchToda", FileKey="Launcher", ExeCommand="", Return="asyncNoWait")
    ui = SUB(product, "UI")
    SUB(product, "UIRef", Id="WixUI_Common")
    for name, size in [("Normal", 9), ("Bigger", 12), ("Title", 10)]:
        SUB(ui, "TextStyle", Id="WixUI_Font_" + name, FaceName="Segoe UI", Size=str(size),
            Bold="yes" if name == "Title" else "no")
    SUB(product, "Property", Id="DefaultUIFont", Value="WixUI_Font_Normal")
    for dialog in ("ErrorDlg", "FatalError", "FilesInUse", "MsiRMFilesInUse", "PrepareDlg",
                   "ProgressDlg", "UserExit", "ExitDialog"):
        SUB(ui, "DialogRef", Id=dialog)
    SUB(ui, "Publish", Dialog="ExitDialog", Control="Finish", Event="DoAction", Value="LaunchToda",
        Order="1").text = "NOT Installed AND NOT REMOVE"
    SUB(ui, "Publish", Dialog="ExitDialog", Control="Finish", Event="EndDialog", Value="Return",
        Order="999").text = "1"
    dlg = SUB(ui, "Dialog", Id="Welcome", Width="340", Height="154", Title="Toda Setup")
    SUB(dlg, "Control", Id="AppIcon", Type="Icon", X="17", Y="7", Width="34", Height="34",
        Text="TodaSetupIcon", IconSize="48", FixedSize="yes")
    SUB(dlg, "Control", Id="Title", Type="Text", X="60", Y="17", Width="264", Height="24",
        Text="{&WixUI_Font_Bigger}" + display)
    SUB(dlg, "Control", Id="Info", Type="Text", X="18", Y="50", Width="306", Height="60",
        Text="Install Toda for your Windows account. The assistant opens at the edge of your desktop. "
             "Requires Microsoft Edge WebView2 Runtime. Close any running copy of Toda before continuing.")
    ok = SUB(dlg, "Control", Id="Install", Type="PushButton", X="178", Y="118", Width="68", Height="20",
             Text="Install", Default="yes")
    SUB(ok, "Publish", Event="EndDialog", Value="Return").text = "1"
    cancel = SUB(dlg, "Control", Id="Cancel", Type="PushButton", X="254", Y="118", Width="68",
                 Height="20", Text="Cancel", Cancel="yes")
    SUB(cancel, "Publish", Event="EndDialog", Value="Exit").text = "1"
    seq = SUB(product, "InstallUISequence")
    SUB(seq, "Show", Dialog="Welcome", Before="ProgressDlg").text = "NOT Installed AND NOT REMOVE"
    return ET.ElementTree(root)


def unsigned_version(manifest):
    version = manifest["version"]
    if not isinstance(version, str) or not VERSION.fullmatch(version):
        raise ValueError("Invalid version.")
    # Keep the installed manifest intact. An unsigned build of a stable tag
    # must never have the filename used by the desktop updater.
    if "preview" not in manifest:
        return f"v{version}-unsigned-test", 0
    preview = manifest["preview"]
    if type(preview) is not int or preview < 1:
        raise ValueError("Invalid preview number.")
    return f"v{version}-preview.{preview}", preview


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    manifest = json.loads((ROOT / "release.json").read_bytes())
    tag, revision = unsigned_version(manifest)
    version = manifest["version"]
    output = ROOT / "output" / f"Toda-{tag}-Windows-x64.msi"
    output.parent.mkdir(exist_ok=True)
    if output.exists():
        raise FileExistsError(output)
    wix = Path(os.environ["WIX"]) / "bin"
    csc = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        payload = work / "payload"
        fetch(PYTHON, work/"python.zip")
        fetch(WEBVIEW, work/"webview.zip")
        stage(payload, work/"python.zip", work/"webview.zip")
        (work/"Version.cs").write_text(
            f'[assembly:System.Reflection.AssemblyVersion("{version}.{revision}")]\n'
            f'[assembly:System.Reflection.AssemblyInformationalVersion("{tag}")]\n')
        subprocess.run([csc,"/nologo","/target:winexe","/platform:x64","/optimize+","/codepage:65001",
                        "/win32icon:Toda.ico","/out:Toda.exe","/r:System.Windows.Forms.dll","/r:System.Drawing.dll",
                        "/r:System.Web.Extensions.dll","/r:Microsoft.Web.WebView2.Core.dll",
                        "/r:Microsoft.Web.WebView2.WinForms.dll",work/"Version.cs",SRC/"Toda.cs"],cwd=payload,check=True)
        display = f"Toda v{version} (unsigned test)" if revision == 0 else "Toda " + tag
        tree = installer(payload, version, display)
        tree.write(work/"Toda.wxs", encoding="utf-8", xml_declaration=True)
        subprocess.run([wix/"candle.exe","-nologo","-arch","x64","Toda.wxs"],cwd=work,check=True)
        subprocess.run([wix/"light.exe","-nologo","-ext","WixUIExtension","-cultures:en-us","-out","Toda.msi","Toda.wixobj"],cwd=work,check=True)
        package = work/"Toda.msi"
        if not 0 < package.stat().st_size <= MAX_SIZE:
            raise ValueError("Unexpected package size")
        shutil.copyfile(package, output)
    with output.open("rb") as stream:
        import hashlib
        print(output.name,hashlib.file_digest(stream,"sha256").hexdigest())


if __name__ == "__main__":
    main()
