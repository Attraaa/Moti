"""Write the licences of Python and every package the analyzer is built with to one file for the app's licenses folder."""
from importlib.metadata import distributions
from pathlib import Path
import sys


def is_licence(file):
    name = file.name.lower()
    return any(word in name for word in ("licen", "copying", "notice")) and file.suffix not in (".py", ".xml")


def sections():
    yield "Python", [(Path(sys.base_prefix) / "LICENSE.txt").read_text(encoding="utf-8"),
                     "Incorporated software: https://docs.python.org/3.12/license.html"]
    for package in sorted(distributions(), key=lambda item: item.metadata["Name"].lower()):
        data = package.metadata
        texts = [Path(package.locate_file(file)).read_text(encoding="utf-8", errors="replace")
                 for file in package.files or [] if is_licence(file)]
        yield f"{data['Name']} {package.version}", texts or [data.get("License-Expression") or data.get("License") or "See the package."]


rule = "=" * 80
Path(sys.argv[1]).write_text("\n\n".join(
    f"{rule}\n{title}\n{rule}\n\n" + "\n\n".join(text.strip() for text in texts) for title, texts in sections()
) + "\n", encoding="utf-8")
