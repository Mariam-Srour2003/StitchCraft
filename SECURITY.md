# Security policy

## Supported versions

Hobbygrid has no versioned releases with long-term support yet. Security fixes
go into the `main` branch; please make sure you are on the latest commit
before reporting.

## Reporting a vulnerability

Please **don't open a public issue** for security problems.

Report it privately instead:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe the problem, how to reproduce it, and what an attacker could do
   with it.

This uses GitHub's
[private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability),
so only the maintainers can see your report.

You can expect a first reply within a week. Once the issue is confirmed, we
will work on a fix, publish a security advisory, and credit you in it unless
you'd rather stay anonymous.

## Scope

Things worth reporting include: authentication or token handling in
`apps/api`, access to another user's projects or patterns, file upload
handling (images sent to the converter), and anything that could run code on
the server. The optional AI service (`services/ai`) is in scope too.
