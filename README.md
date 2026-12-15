# jzlab.org

The jZ Lab website: glossy, with a sense of humor. Built with Jekyll and hosted on GitHub Pages.

## Updating the site

Almost everything lives in `_data/`. Edit those files on GitHub (pencil icon → "Propose changes" → open a pull request). The site rebuilds a minute or two after the pull request is merged.

| To change… | Edit |
|---|---|
| Add yourself / update your card | `_data/people.yml` (+ a square photo in `assets/img/people/`) |
| Post news | `_data/news.yml`, newest first |
| Add a paper | `_data/publications.yml` |
| Research themes | `_data/research.yml` |
| Code projects | `_data/code.yml` |
| Funders | `_data/funding.yml` |
| Footer "Currently: …" line | `_data/status.yml` |
| Email, institution, address | `_config.yml` |

Anything still containing `TODO` shows up on the site with a striped yellow highlight, so missing content is easy to spot.

### Your People card

```yaml
- name: Jane Doe
  group: grad            # pi | postdoc | grad | undergrad | staff | alumni
  role: PhD student
  since: 2026
  studies: Retinal coding
  fun_fact: Has never lost a game of lab-meeting trivia
  photo: jane-doe.jpg    # square, at least 400px, in assets/img/people/
  links:
    scholar: https://scholar.google.com/...
    github: https://github.com/...
```

When you leave, change `group` to `alumni` and add `now_at:`.

## Weekly publications update

Every Monday a GitHub Action (`.github/workflows/update-publications.yml`) looks up the PI's papers on [OpenAlex](https://openalex.org) and, if it finds any not already in `_data/publications.yml`, opens a pull request that adds them to the end of the file. It never edits existing entries, so your hand-made changes (`selected`, `featured`, `theme`, code links) are safe.

- Review the pull request before merging. Name mix-ups are possible, and OpenAlex sometimes reports an odd venue (for example "PubMed Central" for an arXiv paper).
- To keep a paper off the site for good, leave it in the file and add `hidden: true`. Deleting it means it comes back the following week.
- Settings live under `publications_source` in `_config.yml`: the PI's ORCID and OpenAlex ID, and `min_year` (0 = include everything; set a year to skip older papers).
- Run it any time from the Actions tab → "Update publications" → "Run workflow", or locally with `python .github/scripts/update_publications.py --dry-run`.

One-time setup: in the repo's Settings → Actions → General, tick "Allow GitHub Actions to create and approve pull requests", or the Action can't open its pull request.

## The eye

`assets/js/eye.js` runs only on pages with `eye: true` in their front matter (the homepage and the 404 page).

- The iris follows the cursor.
- Clicking anywhere fires a laser that leaves a scorch mark, sparks and smoke. Visitors can switch it off with the "laser: on/off" toggle under the eye. It is off by default for anyone whose system asks for reduced motion.
- Poking the eye five times makes it blink.

## Previewing locally

```sh
bundle install
bundle exec jekyll serve
```

Then open http://localhost:4000.

## Going live on jzlab.org

1. In the repo's Settings → Pages, deploy from the `master` branch.
2. Add a `CNAME` file containing `jzlab.org`, and point the domain's DNS at GitHub Pages (A records for the apex domain; see GitHub's "Managing a custom domain" docs).
3. Tick "Enforce HTTPS". GitHub issues and renews the certificate automatically.

Old URLs (`jzlab_people.html`, `sailcodes.html`, `oodscodes.html`, `funding.html`, `about_jz.html`) redirect to their new pages.
