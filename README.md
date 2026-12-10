<p align="center">
  <img src="docs/icon.svg" alt="i-need-to-see-it" width="140">
</p>

<h1 align="center">i-need-to-see-it</h1>

i-need-to-see-it makes a coding agent draw the big picture of how a feature works. The
agent reads the real code and builds an interactive page of the flow: which components
talk to which, what happens at each step, and what changes in the API. It does the
same for a bug and its fix, or for a manifest.

![A step of an explainer page: the control plane on the left, the node and its pod on the right, storage along the bottom, the data arrow showing where the writes go, the narration beside the scene with the folded "In the API" line, and the step rail underneath](docs/step.png)

## What you get

One HTML page, built from the code at a pinned commit:

- **A diagram** of the components involved, with arrows for who calls whom and for
  where the data goes.
- **Steps** to click through. Each step updates the diagram and explains what happened
  and why, with the numbers that matter and links to the code.
- **A side-by-side view** that puts the flows on one timeline (old and new, or bug and
  fix), with a table of the differences.

With `--detailed` the page also lists the API the subject touches (fields, conditions,
events), says under each step what changed in it, and has a YAML drawer (key Y) that
shows the objects changing step by step.

Every name, number and code link on the page comes from the code at that commit.

The page is one self-contained file. Open it from disk and step with the arrow keys or
a presenter clicker. F is full screen, D is dark mode. The URL keeps the current step,
so you can link to it. In Claude the page is also published as a private Artifact.

If you want text instead of a page, ask for it. "Just explain it" gives an explanation
in chat. "Write this up" saves a Markdown write-up with a code walkthrough.

## Install

Claude Code, as a plugin:

```
/plugin marketplace add noamasu/i-need-to-see-it
/plugin install i-need-to-see-it@i-need-to-see-it
```

By hand, for Claude Code or any agent that reads `SKILL.md` folders:

```bash
git clone https://github.com/noamasu/i-need-to-see-it
cp -r i-need-to-see-it/skills/* ~/.claude/skills/      # or your agent's skills folder
```

It needs `git`, `python3`, and Google Chrome or Chromium, which the skill uses to
check and screenshot its own pages (set `CHROME=/path/to/chrome` if it is not on the
PATH). `node` runs one check in detailed mode. `gh` is used when the code or the PR
is on GitHub.

## Usage

```
/i-need-to-see-it pvc attachment to a pod in k8s
/i-need-to-see-it <paste a pod and a pvc yaml> --detailed
/i-need-to-see-it the bug in TICKET-123 and its fix --for qe
/i-need-to-see-it what we just discussed --presentation --plain
/i-need-to-see-it external snapshots --style redhat
/i-need-to-see-it the login flow --repo ~/src/auth-service --ref v2.3.0
/i-need-to-see-it the retry path --style ~/brand/our-template.pdf

/i-need-to-see-it just explain how hotplug works
/i-need-to-see-it write up this fix so the team can read it later
```

The request can be a few words, YAML manifests, a branch or PR, a design proposal, a
ticket link, a pasted log, or just "this", which means whatever the conversation so
far is about.

| Flag | Effect |
|---|---|
| `--detailed` | adds the API surface view, an "In the API" line under every step, and the YAML drawer (key Y) |
| `--plain` | steps only, without those three |
| `--style <name or file>` | `plain` (default), `redhat`, a saved style, or a file to learn a style from |
| `--repo <path or URL>` | where the code is, if not the current repo |
| `--ref <sha, tag or branch>` | the ref to read the code at |
| `--for qe` / `--for dev` | the audience; QE pages say what to observe and assert at each step |
| `--learning` / `--presentation` | learning adds a Background tab and keeps the full notes; presentation trims each step to fit a projector |

Before it reads any code, the skill asks about what the request left open: the mode,
the audience and the level of detail. These have no defaults. Answer, or say "you
choose" and the agent picks and tells you what it picked.

![The side-by-side view: both flows on one schematic timeline, the takeaway and the table of differences](docs/side-by-side.png)

## Where the files go

The first time, the skill asks for a folder and suggests `~/explainers`. The choice is
saved in `~/.config/i-need-to-see-it/pool` (`$EXPLAINER_POOL` overrides it), and
everything the skill writes goes there:

```
~/explainers/
├── README.md                     # the index, newest first
├── visual/2026-11-07-pvc-attach.html
└── stories/2026-11-07-pvc-attach.md
```

## Styles

A style sets the fonts and the colors. `plain` is the default, and `redhat` follows
Red Hat's slide template, without the logo. To use your own, pass a file (PDF, PPTX,
HTML, CSS or an image): `--style path/to/template.pdf`. The agent reads it and saves
the style under a name you can reuse.

Every style has a dark set behind the Dark switch. Pages open light and ignore the
system theme, so a page looks the same on every projector. More in
`skills/i-need-to-see-it/references/styles/README.md`.

![The API surface view in detailed mode: every field, condition, event and guard the feature adds, object by object, each with a jump to the step where it appears](docs/api-surface.png)

## Example pages

Two finished pages ship with the skill, both about external VM snapshots in KubeVirt:
`skills/i-need-to-see-it/references/snapshot-flows.html` and, in detailed mode,
`skills/i-need-to-see-it/references/snapshot-flows-detailed.html`. The skill uses them
as its quality reference. They are stored as page fragments, so wrap one before
opening it:

```bash
skills/i-need-to-see-it/scripts/standalone.sh skills/i-need-to-see-it/references/snapshot-flows.html /tmp/snapshot-flows.html
```

## What is in the repo

`skills/i-need-to-see-it/SKILL.md` is the procedure the agent follows: read the
request, find the code and pin a commit, follow one concrete example through it,
choose the components and the steps, build the page from `assets/template.html`,
check it, screenshot it, deliver it. Next to it:

- `references/casting.md`: how to get from a request to components, flows and steps,
  with ready-made casts for Kubernetes, CSI and KubeVirt.
- `references/anatomy.md`: how the page template works.
- `references/detailed.md`: the API surface and the YAML drawer.
- `references/modes.md`: the learning and presentation modes.
- `references/explaining.md` and `references/story.md`: the two text outputs.
- `references/styles/`: the styles, and how a new one is learned from a file.
- `scripts/`: build a page from its parts (`build.py`), check it (`check.py`, which
  runs `check.js`), screenshot it (`shoot.sh`), read code in batches (`ranges.sh`),
  write the standalone file (`standalone.sh`), find the releases a commit is in
  (`versions.sh`), remember the output folder (`pool.sh`).

The template grew out of Kubernetes and KubeVirt work, so the examples lean that way.
The diagram pieces are generic: a page about a web service or a queue uses the same
boxes with other names.

## Privacy

A page contains code links, object names and numbers from the code it was built from.
Look at it before you share it with people who should not see that code. Artifacts
are private until you share them. The skill only reads from GitHub, Jira and other
external systems; it never writes to them.

## License

AGPL-3.0, see `LICENSE`.
