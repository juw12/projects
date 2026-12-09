#!/usr/bin/env python3
"""Every Windows installer in this repository has an AppId of its own.

Inno Setup lists an app in Settings > Apps under its AppId, and keeps what its uninstaller needs
there too. Until December 2026, 23 installers here carried one and the same id (copied with the
template; 37 installers in other juw12 repositories carried it as well). Installed on one PC they took
each other's Apps line, and uninstalling one could not find its own files: issue 173.

The id of an installer is uuid5(NAMESPACE_URL, "https://github.com/juw12/projects/tree/main/<folder>"),
upper case, where <folder> is the folder that holds its desktop/ folder (apps/kinibuka, apps/fade/shell).
An id that was given earlier in another way stays as it is: a new id for an app that people have
installed gives them a second Apps line.

    python scripts/check_app_ids.py          every .iss has one AppId, no two the same, none the old shared one
    python scripts/check_app_ids.py --new apps/<name>     print the id for a new installer
"""

import os
import re
import sys
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ADDRESS = "https://github.com/juw12/projects/tree/main/"
# The id 23 installers shared. It is still on PCs under several names, so no installer may carry it.
SHARED_UNTIL_2026_12 = "E81247BA-698B-569E-A6DE-E1E1C366EEFB"
SKIP = {".git", "node_modules", "build", "dist", "__pycache__", ".venv", "venv"}
APP_ID = re.compile(r"^[ \t]*AppId[ \t]*=[ \t]*(.*?)[ \t]*$", re.MULTILINE)
GUID = re.compile(r"^\{\{([0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12})\}$")


def id_for(folder):
    return str(uuid.uuid5(uuid.NAMESPACE_URL, ADDRESS + folder.strip("/").replace(os.sep, "/"))).upper()


def installers(root):
    for current, folders, files in os.walk(root):
        folders[:] = sorted(name for name in folders if name not in SKIP)
        for name in sorted(files):
            if name.endswith(".iss"):
                yield os.path.join(current, name)


def problems(root):
    """What is wrong, as a list of sentences, and how many installers were read."""
    found = []
    seen = {}
    count = 0
    for path in installers(root):
        count += 1
        shown = os.path.relpath(path, root).replace(os.sep, "/")
        with open(path, encoding="utf-8-sig", errors="replace") as handle:
            ids = APP_ID.findall(handle.read())
        if len(ids) != 1:
            found.append("%s: %d AppId lines, there must be one" % (shown, len(ids)))
            continue
        match = GUID.match(ids[0])
        if not match:
            found.append("%s: AppId is %r, it must look like {{XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX}" % (shown, ids[0]))
            continue
        value = match.group(1).upper()
        if value == SHARED_UNTIL_2026_12:
            folder = os.path.dirname(os.path.dirname(shown))
            found.append("%s: carries the id 23 installers shared; give it its own: {{%s}" % (shown, id_for(folder)))
        elif value in seen:
            found.append("%s: same AppId as %s (%s)" % (shown, seen[value], value))
        else:
            seen[value] = shown
    return found, count


def main(arguments):
    if arguments[:1] == ["--new"] and len(arguments) == 2:
        print("AppId={{%s}" % id_for(arguments[1]))
        return 0
    if arguments:
        print(__doc__)
        return 2
    found, count = problems(ROOT)
    if count == 0:
        found.append("no .iss file was found under %s" % ROOT)
    for line in found:
        print("FAIL " + line)
    if found:
        return 1
    print("ok: %d installers, each with an AppId of its own" % count)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
