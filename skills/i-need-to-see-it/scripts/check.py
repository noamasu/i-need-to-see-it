#!/usr/bin/env python3
"""Check a page before looking at it. Prints one line per finding, or "clean".

  check.py <page.html>
  CHROME=/path/to/chrome check.py ...   when Chrome or Chromium is not on PATH

Opens the page in headless Chrome three times, in a frame, and runs check.js on it:
every step in light, every step in dark, every step at phone width. check.js lists
what it looks for.
"""
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
PASSES = {"steps": (1440, 1000), "dark": (1440, 1000), "phone": (390, 1800)}  # the frame's size
MOST = 40  # findings printed; one cause often gives many

# The page sits in a frame so that it can be narrower than Chrome's smallest window, 500 px.
CHECKER = """<!doctype html>
<body style="margin:0">
<iframe id="page" src="page.html" style="width:{width}px; height:{height}px; border:0"></iframe>
<script>const PASS = "{name}";</script>
<script src="{check_js}"></script>
"""

# What the template's engine hands to check.js as window.__page. A page built before the
# template did that gets the same line added to its copy.
NAMES = "FLOWS, BASE, TEXT, LINES, TAGS, API, YAML, VIEWS"
ENGINE_END = "  render();\n})();"
HANDLE = f"  render();\n  window.__page = {{ {NAMES}, go }};\n}})();"


def find_chrome():
    names = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]
    chrome = os.environ.get("CHROME") or next(filter(None, map(shutil.which, names)), None)
    return chrome or sys.exit("check.py: no Chrome or Chromium found; set CHROME=<path>")


def copy_page(page, work):
    """The page as a document Chrome can open from disk, with its data reachable."""
    copy = work / "page.html"
    subprocess.run([HERE / "standalone.sh", page, copy], check=True, stdout=subprocess.DEVNULL)
    text = copy.read_text()
    if "window.__page" not in text:
        has_engine = ENGINE_END in text and all(f"const {name} = " in text for name in NAMES.split(", "))
        if not has_engine:
            sys.exit(f"check.py: {page} does not have the template's engine, so its steps cannot be reached")
        before, _, after = text.rpartition(ENGINE_END)
        copy.write_text(before + HANDLE + after)


def run_pass(chrome, work, name):
    """The findings of one pass: script errors Chrome logged, then what check.js wrote."""
    width, height = PASSES[name]
    checker = work / f"{name}.html"
    checker.write_text(CHECKER.format(name=name, width=width, height=height, check_js=(HERE / "check.js").as_uri()))
    try:
        ran = subprocess.run(
            [chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars",
             "--allow-file-access-from-files", "--enable-logging=stderr", "--virtual-time-budget=10000",
             f"--window-size={max(width, 500)},{height}", "--dump-dom", checker.as_uri()],
            capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return [f"check.py: the {name} pass did not finish"]
    errors = [f"page: script error: {message}" for message in re.findall(r'CONSOLE:\d+\] "(Uncaught .*?)", source: ', ran.stderr)]
    written = re.search(r'<pre id="findings">(.*?)</pre>', ran.stdout, re.S)
    if not written:
        return errors + [f"check.py: the {name} pass did not finish"]
    return errors + html.unescape(written[1]).splitlines()


def main(page):
    chrome = find_chrome()
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        copy_page(page, work)
        lines = [line for name in PASSES for line in run_pass(chrome, work, name)]
    findings = list(dict.fromkeys(line for line in lines if line.strip()))  # each one once, in order
    print("\n".join(findings[:MOST]) or "clean")
    if len(findings) > MOST:
        print(f"… and {len(findings) - MOST} more: fix these and run it again")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
