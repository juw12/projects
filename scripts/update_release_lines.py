#!/usr/bin/env python3
"""Keep the "Newest release" sentence of a card in step with the app's own GitHub releases.

A card whose description ends with a sentence that starts with "Newest release: " gets that sentence
rewritten from the newest release of the repository named in RELEASE_REPOS, for example

    ... Called Hexbane until v0.4.0. Newest release: v0.4.11 (3 Dec 2026), goalie --version; a release publishes itself.

Cards without that sentence are left alone, so a card opts in by ending its description with it.
scripts/apps.json is edited as text: only the one description line changes. Standard library only.

    python scripts/update_release_lines.py             write scripts/apps.json if a sentence is out of date
    python scripts/update_release_lines.py --dry-run   say what would change, write nothing

Runs in .github/workflows/release-lines.yml. The hourly sync in juw12/portfolio then puts the text on the card.
"""

import argparse
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

APPS_JSON = Path(__file__).resolve().parent / "apps.json"
MARKER = " Newest release: "
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# card id in apps.json -> repository whose releases the sentence follows
RELEASE_REPOS = {
    "hexbane": "juw12/goalie",
}


def newest_release(repo):
    request = urllib.request.Request(
        f"https://api.github.com/repos/{repo}/releases/latest",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "juw12-projects-release-lines"},
    )
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def sentence_for(release):
    """'Newest release: v0.4.11 (3 Dec 2026), <headline>.' from a GitHub release."""
    tag = release["tag_name"]
    year, month, day = (int(part) for part in release["published_at"][:10].split("-"))
    text = f"Newest release: {tag} ({day} {MONTHS[month - 1]} {year})"
    title = " ".join((release.get("name") or "").split())
    headline = title.split(": ", 1)[1] if ": " in title else ""
    headline = headline.rstrip(". ")
    return f"{text}, {headline}." if headline else f"{text}."


def description_line(lines, card_id):
    """Index of the "description" line of the card with this id, or None."""
    wanted = re.compile(r'^\s*"id":\s*' + re.escape(json.dumps(card_id)) + r"\s*,?\s*$")
    other_id = re.compile(r'^\s*"id":\s*"')
    inside = False
    for index, line in enumerate(lines):
        if wanted.match(line):
            inside = True
        elif inside and other_id.match(line):
            return None
        elif inside and re.match(r'^\s*"description":\s*"', line):
            return index
    return None


def with_sentence(line, sentence):
    """The description line with its last sentence replaced, or None when the card has not opted in."""
    match = re.match(r'^(\s*"description":\s*)(".*")(,?)\s*$', line)
    if not match:
        return None
    value = json.loads(match.group(2))
    if MARKER not in value:
        return None
    kept = value[: value.index(MARKER)]
    return match.group(1) + json.dumps(kept + " " + sentence, ensure_ascii=False) + match.group(3)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Refresh the 'Newest release' sentence of opted-in cards.")
    parser.add_argument("--dry-run", action="store_true", help="write nothing")
    parser.add_argument("--apps", default=str(APPS_JSON), help="path to apps.json")
    args = parser.parse_args(argv)

    path = Path(args.apps)
    raw = path.read_bytes().decode("utf-8")
    newline = "\r\n" if "\r\n" in raw else "\n"
    lines = raw.split(newline)
    changed = []
    for card_id, repo in RELEASE_REPOS.items():
        index = description_line(lines, card_id)
        if index is None:
            print(f"{card_id}: no card with a description line, skipped")
            continue
        try:
            release = newest_release(repo)
        except Exception as error:  # a network hiccup must not break the run: the next one tries again
            print(f"{card_id}: could not read the newest release of {repo} ({error}), skipped")
            continue
        new_line = with_sentence(lines[index], sentence_for(release))
        if new_line is None:
            print(f"{card_id}: the description has no '{MARKER.strip()}' sentence, left alone")
        elif new_line == lines[index]:
            print(f"{card_id}: up to date ({release['tag_name']})")
        else:
            lines[index] = new_line
            changed.append(f"{card_id} -> {release['tag_name']}")

    if not changed:
        return 0
    text = newline.join(lines)
    json.loads(text)  # refuse to write a file that no longer parses
    if args.dry_run:
        print("would change: " + ", ".join(changed))
        return 0
    path.write_bytes(text.encode("utf-8"))
    print("changed: " + ", ".join(changed))
    return 0


if __name__ == "__main__":
    sys.exit(main())
