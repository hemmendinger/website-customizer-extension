# 1. Parts and contracts

Accepted, 2026-12-24

## Context

The old extension was one script with a branch for each website. This one should grow to several websites
without the parts getting in each other's way, and one person has to keep it running.

## Decision

- **One extension, one codebase, two builds.** Two separate extensions would mean every fix twice. The browsers
  differ in little that we use: a few manifest entries.
- **A core that knows no website, and one folder per website.** Inside a website's folder, `adapter` is the only
  part that knows its markup, and `domain` is logic without a page.
- **Features get everything handed to them** (page model, options, signal) and say what they want. They do not
  look things up themselves.
- **One way to clean up:** an `AbortSignal` that every listener, observer and element is tied to. Nobody can
  forget to write a `destroy` function, because there is none.
- **Descriptions are separate from code.** The popup and the settings page need a feature's name and options,
  not its page code. So each feature has a `settings.ts` that they may import and a `feature.ts` that they may
  not.
- **Plain lists instead of discovery.** Websites and features are named in arrays. Nothing scans folders.
- **Two stored entries for each feature:** `enabled:<id>`, written by the popup, and `options:<id>`, written by the
  settings page and the feature itself. In one entry, two pages that write at the same moment could undo each
  other's changes. There is no version number: a feature's `parseOptions` has to cope with whatever it finds, and
  what it cannot use becomes the default.

## Consequences

- A small feature needs two files and two lines in lists. That is the price for keeping them apart.
- A feature's id is part of what is stored. Renaming it loses its settings.
- The settings page is written by hand for each website. Generating it from descriptions can wait until a second
  website shows what they have in common.
