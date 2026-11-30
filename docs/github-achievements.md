# GitHub achievements: a checklist for the owner

GitHub shows achievement badges on your profile for certain activity. GitHub
has **no official list** of them or their thresholds; the numbers below come
from community guides and may change. Achievements are earned by normal,
genuine project work. None of the steps below are needed for Hobbygrid
itself.

## One-time repository settings

These need the owner's account, in the repository's **Settings**:

- [ ] **Rename the repository** from `StitchCraft` to `Hobbygrid`
      (Settings → General → Repository name). GitHub redirects the old URL,
      so existing links and clones keep working. The CI badge in the README
      already points at the new name and starts working once this is done.
- [ ] **Enable Discussions** (Settings → General → Features → Discussions).
      The issue form's "Questions and ideas" link points there, and Galaxy
      Brain needs it.
- [ ] **Add a description, website and topics** (the gear icon next to
      "About" on the repository's front page). Suggested topics:
      `cross-stitch`, `perler-beads`, `fuse-beads`, `hama-beads`,
      `diamond-painting`, `paint-by-number`, `pattern-generator`, `pixel-art`,
      `angular`, `nestjs`, `nx`, `image-processing`.
- [ ] Optional: turn on **private vulnerability reporting**
      (Settings → Security → Private vulnerability reporting), which
      [SECURITY.md](../SECURITY.md) asks people to use.

## Achievements

| Achievement         | How it's earned                                                   | Tiers (community guides)      | How this project earns it                                                                                                                                                                                                                        |
| ------------------- | ----------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pull Shark          | Pull requests you opened get merged                               | 2, 16, 128, 1024 merged PRs   | Every feature lands through a pull request into `develop` (see [CONTRIBUTING.md](../CONTRIBUTING.md#branching)), so it grows with the project.                                                                                                   |
| YOLO                | Merge a pull request without a review                             | Once                          | Merging one of your own PRs before anyone reviews it. Fine for small docs changes; for anything bigger, a review is worth the wait.                                                                                                              |
| Quickdraw           | Close an issue or pull request within 5 minutes of opening it     | Once                          | Happens naturally, e.g. closing an issue you opened by mistake or a duplicate.                                                                                                                                                                   |
| Pair Extraordinaire | Co-authored commits in merged pull requests                       | 1, 10, 24, 48 (approx.)       | Commits with a `Co-Authored-By: Name <email>` trailer, when pairing with someone. The co-author's email must belong to a real GitHub account (their own address or their `@users.noreply.github.com` address), otherwise GitHub can't credit it. |
| Galaxy Brain        | Answers you give in Discussions get marked as the accepted answer | 2, 8, 16, 32 accepted answers | Needs Discussions enabled (see above). Answer people's questions in the Q&A category; they mark the answer that helped.                                                                                                                          |
| Starstruck          | A repository you created gets stars                               | 16, 128, 512, 4096 stars      | A clear README, good topics and sharing it with craft communities help people find it.                                                                                                                                                           |
| Public Sponsor      | Sponsor an open source contributor through GitHub Sponsors        | Once                          | Sponsor a project Hobbygrid depends on (for example one of the libraries in `package.json`). This repository doesn't take sponsorships itself.                                                                                                   |

## Checklist

- [ ] Pull Shark: 2 merged PRs
- [ ] Pull Shark: 16 merged PRs
- [ ] Pull Shark: 128 merged PRs
- [ ] Pull Shark: 1024 merged PRs
- [ ] YOLO
- [ ] Quickdraw
- [ ] Pair Extraordinaire
- [ ] Galaxy Brain (after enabling Discussions)
- [ ] Starstruck: 16 stars
- [ ] Starstruck: 128 stars
- [ ] Starstruck: 512 stars
- [ ] Starstruck: 4096 stars
- [ ] Public Sponsor
