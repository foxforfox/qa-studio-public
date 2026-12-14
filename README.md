# QA Studio

A small, offline Mac app for checking generated product photos against the reference photos they were made from.
It is built to work alongside Claude Code: a session can put photos in front of you, you answer in the app, and the
answer goes back to that session.

## What it does

- **Finds every product photo** in your photo folders by its SKU (`S` + 6 or 7 digits in the path) and sorts it:
  reference photo, finished, in progress, older version, mask or sheet.
- **Compares two photos**: side by side, a slider, see-through, blink, and a differences map. Old on the left,
  new on the right.
- **Your verdict per product**: Looks good, Needs work, Skip. Flags and notes are Finder tags and Finder comments,
  so they stay with the files.
- **Draw on a photo** to show where something is wrong; the marked-up copy is saved beside your notes.
- **Time Machine** steps back through the older versions of a photo.
- **Jobs**: your own lists of products, with due dates.
- **Cards from Claude** (`qa_show.py`): a session sends photos with one short point per problem; they pop up in the
  app, and your answer (and drawings) go back to the session that sent them.
- **Drag to AI**: drag a product out of the window onto any AI chat; it drops a brief with your notes and drawings first.
- **Links in a chat**: `qastudio://S1234567` or `http://localhost:47873/S1234567` opens that product.

## Build and run

Needs a Mac (macOS 13 or later) with the Xcode command line tools (`xcode-select --install`). No packages, no build
step for the interface.

    ./build.sh          # builds ~/Applications/QA Studio.app
    tests/all.sh        # the self-tests (see Tests below)

## Set up

Open the gear (Setup) and pick your photo folders:

- **Deliveries**: where finished sets are delivered (a Dropbox, say). Camera shoots there count as reference photos;
  folders with `AI` or `GEN` in their name count as finished work.
- **Working files**: renders and edits in progress.
- **Data folder**: jobs, cards from Claude and drawings. Put it in iCloud Drive to share it between your Macs.

With nothing set, the app looks in `~/Library/CloudStorage/Dropbox` and `iCloud Drive/QA Studio`. Setup also takes
extra folder words for the sorting, and your own keys.

## With Claude Code

    python3 qa_show.py show --sku S1234567 --left "<reference photo>" --right "<our result>" \
        --title "S1234567 Lace Top: back view" --point "Back hem: 2 cm shorter than the reference" --wait 600
    python3 qa_show.py answers          # what you answered
    python3 qa_show.py link S1234567    # a link that opens the product

The top of `qa_show.py` explains every command and how a card must be written.

## Sending verdicts to a server (optional)

Off unless set. With `"studioURL": "https://…"` in `~/Library/Application Support/QA Studio/settings.json`, every
verdict is written to an outbox on this Mac and sent as `POST /api/qa/verdicts` with `Authorization: Bearer <token>`.
A row is `{"v":1,"id":<uuid>,"at":…,"sku":…,"path":…,"sha256":…,"bytes":…,"status":…,"note":…,"device":…}`; `path`
is below the Deliveries folder (photos outside it are skipped), `status` is `good`, `needs`, `skip` or `todo`.
Batches of at most 200; offline or a server error is retried, doubling up to 15 minutes; a 401 or 403 stops until the
token changes. The token is a Keychain item:
`security add-generic-password -s "QA Studio verdicts" -a qa-studio -w`.

## What is here

- `mac/*.swift`: the Mac side, one file per role (`main.swift` window and start-up, `Bridge.swift` every call the page
  makes, `Catalog.swift` / `Views.swift` / `Photos.swift` the photo catalogue and its sorting rules, `Finder.swift`
  tags, comments and the folder walk, `Settings.swift` Setup, `Studio.swift` verdicts, `Desk.swift` cards,
  `Files.swift` drawings and briefs, `Poses.swift` which way a person faces, `Links.swift` chat links,
  `Update.swift` Reload / Update).
- `web/`: the interface. Plain HTML, CSS and JavaScript, loaded in order, one shared scope.
- `qa_show.py`: the command a Claude session runs.
- `icon/`: the app icon and the script that draws it.
- `tests/`: self-tests that run inside the real app, in a window kept behind yours, on scratch copies of the data.

## Tests

`tests/all.sh` builds nothing; build first. The tests that need no photos of yours (Setup, the card rules, links,
verdicts, the jobs file) bring their own scratch data. Most page tests look for real products in your photo folders
and fail or skip without them.

`release.sh` (build, every test, then `release.json`) is how a change reaches a second Mac: the app there offers
Reload or Update by itself.

## Licence

MIT, see `LICENSE`.
