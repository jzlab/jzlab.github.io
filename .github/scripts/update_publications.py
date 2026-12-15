#!/usr/bin/env python3
"""Add new papers to _data/publications.yml from OpenAlex.

Append-only: existing entries (and any hand edits such as selected, featured,
theme, figure or code links) are never changed. New papers are appended at the
end of the file under a dated comment, ready for review in a pull request.

Usage:
  python .github/scripts/update_publications.py            # update the file
  python .github/scripts/update_publications.py --dry-run  # print what would be added
  python .github/scripts/update_publications.py --find-author "Jane Doe"
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
PUBS = ROOT / "_data" / "publications.yml"
PEOPLE = ROOT / "_data" / "people.yml"
CONFIG = ROOT / "_config.yml"
API = "https://api.openalex.org"
UA = {"User-Agent": "jzlab-site-publications-bot"}

KEEP_TYPES = {"article", "preprint", "review", "book-chapter", "letter"}
SKIP_TITLE = re.compile(r"^(author )?(correction|erratum|corrigendum|retraction)\b", re.I)
PREPRINT_SERVERS = re.compile(r"biorxiv|arxiv|medrxiv|research square|ssrn|preprints", re.I)


def get(path, params=None):
    url = f"{API}{path}"
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def norm(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]", "", text.lower())


def bare_doi(doi):
    return re.sub(r"^https?://(dx\.)?doi\.org/", "", (doi or "").strip(), flags=re.I).lower()


def load_yaml(path):
    if not path.exists():
        return None
    return yaml.safe_load(path.read_text(encoding="utf-8"))


# ---------- Authors ----------

def find_author(name):
    res = get("/authors", {"search": name, "per_page": 10})["results"]
    if not res:
        print("No matches.")
    for a in res:
        inst = ", ".join(i["display_name"] for i in (a.get("last_known_institutions") or []))
        print(f"{a['id'].rsplit('/', 1)[-1]}  {a['display_name']}  orcid={a.get('orcid')}  works={a['works_count']}  {inst}")


def resolve_author(cfg):
    src = (cfg or {}).get("publications_source") or {}
    if src.get("openalex_author"):
        return src["openalex_author"]
    if src.get("orcid"):
        return get(f"/authors/orcid:{src['orcid']}")["id"].rsplit("/", 1)[-1]
    sys.exit("Set publications_source.openalex_author or .orcid in _config.yml.")


def short_name(display):
    parts = display.replace(".", " ").split()
    if not parts:
        return display
    initials = "".join(p[0] for p in parts[:-1] if p[0].isalpha()).upper()
    return f"{parts[-1]} {initials}".strip()


def name_key(display):
    parts = display.replace(".", " ").split()
    return (norm(parts[-1]), norm(parts[0])[:1]) if parts else ("", "")


def bold_keys(cfg):
    """Names to bold in author lists: just the PI (site.pi in _config.yml)."""
    pi = (cfg or {}).get("pi")
    return {name_key(pi)} if pi else set()


# ---------- Works ----------

def fetch_works(author_id):
    works, cursor = [], "*"
    while cursor:
        page = get("/works", {
            "filter": f"author.id:{author_id}",
            "per_page": 200,
            "cursor": cursor,
            "select": "id,doi,title,publication_year,type,authorships,primary_location,locations,best_oa_location",
        })
        works += page["results"]
        cursor = page["meta"].get("next_cursor")
    return works


def is_preprint(work):
    src = ((work.get("primary_location") or {}).get("source") or {}).get("display_name") or ""
    return work.get("type") == "preprint" or bool(PREPRINT_SERVERS.search(src))


def preprint_link(work):
    for loc in work.get("locations") or []:
        src = (loc.get("source") or {}).get("display_name") or ""
        if PREPRINT_SERVERS.search(src) and loc.get("landing_page_url"):
            return loc["landing_page_url"]
    return None


def to_entry(work, lab):
    authors = []
    for a in work.get("authorships") or []:
        disp = (a.get("author") or {}).get("display_name") or ""
        if not disp:
            continue
        s = short_name(disp)
        authors.append(f"**{s}**" if name_key(disp) in lab else s)

    venue = ((work.get("primary_location") or {}).get("source") or {}).get("display_name")
    if venue and PREPRINT_SERVERS.search(venue):
        venue = re.sub(r"\s*\(.*\)$", "", venue)  # "bioRxiv (Cold Spring Harbor Laboratory)" → "bioRxiv"
    links = {}
    if work.get("doi"):
        links["paper"] = work["doi"]
    pdf = (work.get("best_oa_location") or {}).get("pdf_url")
    if pdf:
        links["pdf"] = pdf
    pre = preprint_link(work)
    if pre and pre not in links.values():
        links["preprint"] = pre

    entry = {
        "title": (work.get("title") or "").strip(),
        "authors": ", ".join(authors),
        "venue": venue or ("Preprint" if is_preprint(work) else ""),
        "year": work.get("publication_year"),
    }
    if links:
        entry["links"] = links
    entry["openalex"] = work["id"].rsplit("/", 1)[-1]
    return entry


def choose(works):
    """One entry per paper: prefer the published version over preprints, keep the preprint link."""
    groups = {}
    for w in works:
        title = w.get("title") or ""
        if not title or w.get("type") not in KEEP_TYPES or SKIP_TITLE.search(title):
            continue
        groups.setdefault(norm(title), []).append(w)
    chosen = []
    for versions in groups.values():
        versions.sort(key=lambda w: (is_preprint(w), not w.get("doi"), -(w.get("publication_year") or 0)))
        best = versions[0]
        if not preprint_link(best):
            for v in versions[1:]:
                if is_preprint(v):
                    best = dict(best)
                    best["locations"] = (best.get("locations") or []) + (v.get("locations") or [])
                    break
        chosen.append(best)
    return chosen


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--find-author", metavar="NAME")
    args = ap.parse_args()

    if args.find_author:
        find_author(args.find_author)
        return

    cfg = load_yaml(CONFIG) or {}
    author = resolve_author(cfg)
    min_year = int((cfg.get("publications_source") or {}).get("min_year") or 0)
    existing = load_yaml(PUBS) or []
    seen_titles = {norm(p.get("title")) for p in existing}
    seen_dois = {bare_doi((p.get("links") or {}).get("paper")) for p in existing} - {""}
    seen_ids = {p.get("openalex") for p in existing} - {None}

    lab = bold_keys(cfg)
    new = []
    for w in choose(fetch_works(author)):
        wid = w["id"].rsplit("/", 1)[-1]
        if (w.get("publication_year") or 0) < min_year:
            continue
        if wid in seen_ids or norm(w["title"]) in seen_titles or (w.get("doi") and bare_doi(w["doi"]) in seen_dois):
            continue
        new.append(to_entry(w, lab))
    new.sort(key=lambda e: (-(e["year"] or 0), e["title"].lower()))

    summary = f"{len(new)} new publication(s) found for OpenAlex author {author}."
    print(summary)
    for e in new:
        print(f"  {e['year']}  {e['title']}")

    if new and not args.dry_run:
        block = yaml.safe_dump(new, sort_keys=False, allow_unicode=True, width=1000)
        stamp = dt.date.today().isoformat()
        text = PUBS.read_text(encoding="utf-8") if PUBS.exists() else ""
        if text and not text.endswith("\n"):
            text += "\n"
        text += f"\n# Added automatically from OpenAlex on {stamp}. Check authors, venues and links.\n{block}"
        PUBS.write_text(text, encoding="utf-8")
    elif new:
        print("\n" + yaml.safe_dump(new, sort_keys=False, allow_unicode=True, width=1000))

    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"count={len(new)}\n")


if __name__ == "__main__":
    main()
