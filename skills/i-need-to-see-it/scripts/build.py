#!/usr/bin/env python3
"""Build a page from its parts, so nobody has to read the template's CSS and engine.

The template marks each place a page changes with two comment lines, "part: <name>"
and "end part". Each place is one small file under <dir>/parts/.

  build.py init <dir>               write the template's parts to <dir>/parts/, to edit
  build.py page <dir> <out.html>    the template with <dir>/parts/ put back in
  build.py parts <page.html> <dir>  the parts of a page built this way, e.g. to reuse
                                    the drawing of a page in the pool

A part missing from <dir>/parts/ keeps the template's text.
"""
import re
import sys
from pathlib import Path

TEMPLATE = Path(__file__).resolve().parent.parent / "assets" / "template.html"

# A marker line, the part's lines, an end marker line. A marker is a comment in the
# language around it: HTML, CSS or JavaScript.
PART = re.compile(r"^[ \t]*(?:<!--|/\*|//) part: (\S+).*\n((?:.*\n)*?)[ \t]*(?:<!--|/\*|//) end part", re.M)
# The title is the page's first line, so it cannot sit between marker lines.
TITLE = re.compile(r"<title>(.*?)</title>")


def read(page):
    """The parts of a page, as {name: text}."""
    parts = {m[1]: m[2] for m in PART.finditer(page)}
    title = TITLE.search(page)
    if title:
        parts["title.txt"] = title[1]
    return parts


def fill(page, parts):
    """The page with the given parts in place of its own."""
    def part(m):
        text = parts.get(m[1], m[2])
        if text and not text.endswith("\n"):
            text += "\n"
        return page[m.start():m.start(2)] + text + page[m.end(2):m.end()]

    filled = PART.sub(part, page)
    if "title.txt" in parts:
        filled = TITLE.sub(lambda m: "<title>" + parts["title.txt"].strip() + "</title>", filled, count=1)
    return filled


def write(parts, d):
    out = Path(d) / "parts"
    out.mkdir(parents=True, exist_ok=True)
    for name, text in parts.items():
        (out / name).write_text(text)
    print(f"{out}: {len(parts)} parts")


def main(args):
    template = TEMPLATE.read_text()
    if len(args) == 2 and args[0] == "init":
        if (Path(args[1]) / "parts").exists():
            sys.exit(f"{args[1]}/parts exists; not overwriting it")
        write(read(template), args[1])
    elif len(args) == 3 and args[0] == "parts":
        parts = read(Path(args[1]).read_text())
        if len(parts) < 2:
            sys.exit(f"{args[1]} has no marked parts: it was built before the template marked them")
        write(parts, args[2])
    elif len(args) == 3 and args[0] == "page":
        parts = {f.name: f.read_text() for f in (Path(args[1]) / "parts").iterdir()}
        unknown = sorted(set(parts) - set(read(template)))
        if unknown:
            sys.exit(f"not a part of the template: {' '.join(unknown)}")
        page = fill(template, parts)
        Path(args[2]).write_text(page)
        todo = page.count("TODO")
        print(f"{args[2]}: {len(page.splitlines())} lines" + (f", {todo} TODO left" if todo else ""))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
