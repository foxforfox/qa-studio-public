#!/usr/bin/python3
"""qa_show.py: put photos in front of the reviewer in QA Studio, and read her answer.

A Claude session calls this instead of only naming a path. It writes one small card file into
QA Studio's desk folder (iCloud Drive/QA Studio/data/desk/, shared by both Macs). The app
notices within 2 s: the card pops up, the app comes to the front, the photos go on the compare
stage, and her answer (Looks good / Needs work / a typed reply) is written back into the card.

  Show something and wait for her answer (prints the answer as JSON; exit 0 = answered,
  2 = no answer yet, 3 = she dismissed it without answering):
    qa_show.py show --title "S9000003 Lace Top: back view fixed" \\
        --point "Left shoulder: stray strap removed" \\
        --point "Back hem: still 2 cm short of the product photo" \\
        --sku S9000003 --left "<reference photo>" --right "<our result>" --wait 600

  HOW TO WRITE A CARD. The command refuses anything else:
    --point "Where: what"   one per spot, at most 6. Where = the place on the photo in 1 to 5 words
                            ("Left hip lacing", "Right wrist cuff", "Floor, bottom left"). What = the
                            problem, or what changed, in plain words with the number if there is one.
                            At most 110 characters each. Worst first.
    --text "one line"       optional, at most 140 characters, one line: only what no point can say
                            ("Photo 2 is the zoom", "Re-roll 2 of 3"). Never a paragraph.
    A card whose title or text names a problem or a fix (fixed, wrong, fault, missing, re-roll…) must
    carry at least one --point. Reports, audits, prompt text and QA results stay in files: name the
    file in --text if she needs it.
    qa_show.py show --title "Review sheet" --photo "<sheet.jpg>"            (one photo fills the stage)
    qa_show.py show ... --photo A --photo B --photo C                      (extra photos: a strip to click)
    A photo may be an https link (a fal result): it is downloaded into the desk folder first.

  A card is about a PRODUCT: pass --sku (or have the SKU in the title or the photo's path; it is read
  from there). With a SKU the app shows the product's name, puts the reference photo on the left when
  you only sent ours (--right or one --photo), and lists every photo of the product underneath.
  --replaces ID (or "last" = this session's last unanswered card for the same SKU) takes the older
  card off her list when this one supersedes it.

  Open a product in the app, next to the reference photo (no card, no answer; for "show me S…"):
    qa_show.py open S9000003 [S… …]      (this Mac at once through qastudio://, the other Mac in seconds)

  Write SKUs so she can click them and knows what they are (ALWAYS, in every reply that names a SKU):
    qa_show.py link S9000003 S9000012    prints  [S9000003 Lace Top](http://localhost:47873/S9000003)
  Clicking the link opens that product in QA Studio (the app answers that address itself; it must be running).
  Always take the link from this command: its form changed on 2026-11-23, when the Claude desktop app stopped
  opening qastudio:// links. A name comes from the product's delivered Output
  folder; most products have none, so give the name once when you know it (the sheet, the brief):
    qa_show.py name S9000005 "Black Boots" [S… "name" …]
  It then shows in the app everywhere and in `link`. (The hook also learns a name from a link's words.)

  The Stop hook (the project's .claude/settings.json) runs `qa_show.py hook` after every reply: each SKU
  the reply named is listed in the app under "Mentioned in chat" with its photo and name. Nothing to call.

  Say what this session is working on (shown on that product everywhere in the app):
    qa_show.py working --sku S9000003 --text "re-rolling the back view" --link "<session or fal link>"
    qa_show.py done --sku S9000003          (when finished; also takes --id)

  See what she drew on photos (Draw in the app): the marked-up copy of each photo, newest first
    qa_show.py marks                (every drawing)      qa_show.py marks --sku S9000003
  An answer to a card also carries "marked": the marked-up copies of the photos she had on screen.

  HER ANSWER REACHES THE SESSION THAT SENT THE CARD (2026-11-23). A card remembers its session. Three ways, and
  the app shows her which one happened ("Claude is waiting for your answer" / "Claude has your answer" / "not read yet"):
    1. You wait for it. Short: `show … --wait 600`. Long, while you go on working (do this whenever you do not
       block on the answer): `show …` and then, AS A BACKGROUND COMMAND (run_in_background),
           qa_show.py answers --id ID --wait 43200
       It ends the moment she answers and that wakes you, even when you were idle.
    2. You were not waiting: the Stop hook hands you the answer when your current step ends (it keeps you going
       with her words), and the UserPromptSubmit hook when she next writes to you.
    3. `qa_show.py answers` lists every answered card, newest first (also other sessions').
    qa_show.py list               (everything on the desk)

Options: --link URL (https, claude or claude-cli; a button in the app), --from "label" (which
session), --no-front (bounce in the Dock only, don't bring the app forward), --no-open (don't
start the app on this Mac). QA_DESK=<folder> uses another desk folder (tests).
Cards older than 14 days are removed on each run.
Nothing here needs the internet except downloading an https photo.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
import uuid
from pathlib import Path

HOME = Path.home()
# The desk is in the data folder QA Studio's Setup (the gear) names for this Mac; else the usual one in iCloud.
def _data_dir():
    try:
        return Path(json.loads((HOME / "Library/Application Support/QA Studio/settings.json").read_text())["data"])
    except Exception:
        return HOME / "Library/Mobile Documents/com~apple~CloudDocs/QA Studio/data"
DESK = Path(os.environ.get("QA_DESK") or _data_dir() / "desk")
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".gif", ".heic"}
LINK_SCHEMES = ("https://", "claude://", "claude-cli://")
KEEP_DAYS = 14
KEEP_SAID_DAYS = 3        # SKUs named in a chat stay listed this long
KEEP_OPEN_DAYS = 1        # an "open this product" request is only ever acted on within minutes
SAID_MAX = 40             # SKUs kept per session
SKU = re.compile(r"(?<![A-Za-z0-9])S\d{6,7}(?!\d)")
CATALOG = HOME / "Library/Caches/io.github.foxforfox.qastudio/catalog.json"   # the app's last scan (per Mac)
APP = HOME / "Applications/QA Studio.app"
DOWNLOAD_LIMIT = 80 * 1024 * 1024
# A SKU link she can click in a chat. The Claude desktop app stopped opening qastudio:// links (2026-11-23) but
# opens localhost ones, so QA Studio answers this address itself, on this Mac only (mac/Links.swift LinkServer).
# The app has to be running; qastudio://S… still works from a Terminal (`open`) and starts the app.
LINK = "http://localhost:47873/"
LINK_IN_REPLY = r"\]\((?:qastudio://|http://localhost:47873/)"
# The Claude Code session this command runs in ("" outside one). A card remembers it, so her answer can be handed
# to the session that sent the card and to no other.
SESSION = os.environ.get("CLAUDE_CODE_SESSION_ID", "")
HOST_SESSION = os.environ.get("CLAUDE_CODE_HOST_SESSION_ID", "")   # the desktop app's own id for it (local_…)


def fail(message):
    sys.exit(f"qa_show: {message}")


POINTS_MAX, POINT_MAX, TEXT_MAX = 6, 110, 140
NAMES_A_PROBLEM = re.compile(r"\b(fix(ed|es|ing)?|faults?|wrong|problems?|issues?|fail(s|ed)?|broken|missing|mismatch\w*|"
                             r"defects?|flaws?|artifacts?|re-?rolls?|re-?do(ne)?|redrawn|removed|repaired|corrected)\b", re.I)
CARD_RULE = ('Write it as points, one per spot: --point "Where: what" (where = the place on the photo in 1 to 5 words, '
             f'what = the problem or the change; at most {POINT_MAX} characters, at most {POINTS_MAX} points, worst first). '
             f'--text is one line of at most {TEXT_MAX} characters, or nothing. Help: the top of qa_show.py.')


def card_words(args):
    """The card's text and points, checked: short, and every point says where to look and what."""
    text = (args.text or "").strip()
    points = [" ".join(p.split()) for p in (args.point or [])]
    if "\n" in text or len(text) > TEXT_MAX:
        fail(f"--text is {len(text)} characters{' on several lines' if chr(10) in text else ''}; she reads cards at a glance. {CARD_RULE}")
    if len(points) > POINTS_MAX:
        fail(f"{len(points)} points; keep the {POINTS_MAX} that matter most and put the rest in a file. {CARD_RULE}")
    for p in points:
        where, colon, what = p.partition(": ")
        if not colon or not what.strip() or not 1 <= len(where.split()) <= 5:
            fail(f'this point does not say where to look, then what: "{p}". {CARD_RULE}')
        if len(p) > POINT_MAX:
            fail(f'this point is {len(p)} characters: "{p[:60]}…". {CARD_RULE}')
    if not points and NAMES_A_PROBLEM.search(f"{args.title or ''} {text}"):
        fail(f"this card names a problem or a fix but has no --point saying where to look. {CARD_RULE}")
    return text, points


def this_mac():
    """neo, mac-mini: the Mac's own short name, as the logs use it."""
    try:
        name = subprocess.run(["scutil", "--get", "LocalHostName"], capture_output=True, text=True).stdout.strip()
    except OSError:
        name = ""
    return (name or os.uname().nodename.split(".")[0]).lower()


def card_path(card_id):
    return DESK / f"{card_id}.json"


def sent_at(card):
    at = card.get("at")
    return at if isinstance(at, (int, float)) else 0


def read_cards():
    """Every card on the desk, newest first. A card's id must be its file's name (the app has the
    same rule): the id is used to build paths, so a file claiming another id is left out."""
    cards = []
    for f in DESK.glob("*.json"):
        try:
            card = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        if isinstance(card, dict) and card.get("id") == f.stem and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", f.stem):
            cards.append(card)
    return sorted(cards, key=lambda c: -sent_at(c))


def write_card(card):
    DESK.mkdir(parents=True, exist_ok=True)
    tmp = DESK / f".{card['id']}.tmp"
    tmp.write_text(json.dumps(card, indent=1, ensure_ascii=False))
    tmp.replace(card_path(card["id"]))  # whole file at once: the app never reads half a card


def remove_card(card):
    card_path(card["id"]).unlink(missing_ok=True)
    for f in (DESK / "files").glob(f"{card['id']}-*"):
        f.unlink(missing_ok=True)


def prune():
    """Cards older than 14 days go away, answered or not; chat mentions after 3 days, open requests after 1."""
    keep = {"said": KEEP_SAID_DAYS, "open": KEEP_OPEN_DAYS}
    now = time.time()
    for card in read_cards():
        if card.get("kind") == "names":
            continue  # the product names are kept
        if sent_at(card) < now - keep.get(card.get("kind"), KEEP_DAYS) * 86400:
            remove_card(card)


def skus_in(text):
    """Every SKU in a text, in order, once each."""
    return list(dict.fromkeys(SKU.findall(text or "")))


def given_names():
    """Product names sessions gave (the desk's names.json): SKU -> name."""
    try:
        names = json.loads(card_path("names").read_text()).get("names")
    except (OSError, ValueError):
        return {}
    return names if isinstance(names, dict) else {}


def give_names(new):
    """Adds product names for the app and for `link`. A name already there is replaced."""
    new = {sku: " ".join(name.split())[:80] for sku, name in new.items() if SKU.fullmatch(sku) and name.strip()}
    names = given_names()
    if all(names.get(sku) == name for sku, name in new.items()):
        return names
    names.update(new)
    write_card({"id": "names", "at": int(time.time()), "kind": "names", "names": names})
    return names


def product_names(skus):
    """SKU -> product name: from the app's last scan (a delivered '<SKU> <name> Output' folder), else the
    name a session gave."""
    names = {sku: name for sku, name in given_names().items() if sku in skus}
    try:
        text = CATALOG.read_text()
    except OSError:
        return names
    for sku in skus:
        found = re.findall(r"/%s ([^/\"\\]+?) Output\\?/" % re.escape(sku), text)  # the scan writes "/" as "\/"
        if found:
            names[sku] = found[-1]
    return names


def photo(value, card_id, n):
    """A local image under the home folder, as an absolute path; an https image is downloaded first."""
    if value.startswith("https://"):
        ext = os.path.splitext(value.split("?")[0])[1].lower()
        if ext not in IMAGE_EXT:
            ext = ".png"
        target = DESK / "files" / f"{card_id}-{n}{ext}"
        target.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(value, headers={"User-Agent": "qa-show"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read(DOWNLOAD_LIMIT + 1)
        except OSError as e:
            fail(f"could not download {value}: {e}")
        if len(data) > DOWNLOAD_LIMIT:
            fail(f"that photo is larger than {DOWNLOAD_LIMIT >> 20} MB: {value}")
        target.write_bytes(data)
        return str(target)
    p = Path(value).expanduser().resolve()
    if not p.is_file():
        fail(f"no such photo: {value}")
    if p.suffix.lower() not in IMAGE_EXT:
        fail(f"not an image QA Studio shows ({', '.join(sorted(IMAGE_EXT))}): {value}")
    if HOME.resolve() not in p.parents:
        fail(f"QA Studio only shows photos under {HOME}: {value}")
    return str(p)


def checked_link(link):
    if link and not link.startswith(LINK_SCHEMES):
        fail(f"--link must start with one of {', '.join(LINK_SCHEMES)}")
    return link or ""


def new_id():
    return time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:6]


def new_card(args, kind):
    card_id = new_id()
    sku = (args.sku or "").upper() or (skus_in(args.title) or [""])[-1]  # no --sku: the SKU in the title
    if sku and not re.fullmatch(r"S\d{6,7}", sku):
        fail(f"--sku looks like S9000003, got {args.sku}")
    return {
        "id": card_id, "at": int(time.time()), "kind": kind,
        "from": " · ".join(x for x in (this_mac(), args.sender) if x),
        "title": args.title or "", "text": args.text or "", "sku": sku, "link": checked_link(args.link),
        "session": SESSION, "host_session": HOST_SESSION,
    }


def open_app():
    """Start QA Studio on this Mac if it is installed (already running: the app brings itself forward)."""
    if APP.exists():
        subprocess.run(["open", "-g", str(APP)], check=False)


GONE = {"verdict": "dismissed", "note": ""}  # she took the card off the list (or it was removed) without answering


def final_answer(card_id):
    """Her answer, once it is finished (a 'Needs work' still being typed is a draft); GONE when the
    card was dismissed or no longer exists; None while she has not answered."""
    try:
        card = json.loads(card_path(card_id).read_text())
    except FileNotFoundError:
        time.sleep(3)  # not a blip while iCloud swaps the file: still missing after 3 s means removed
        return None if card_path(card_id).exists() else GONE
    except (OSError, ValueError):
        return None  # mid-write or mid-sync: look again
    answer = card.get("answer")
    if answer and not answer.get("draft"):
        return answer
    if card.get("status") == "replaced":  # a newer card about the same product took its place: read that one's answer
        return {"verdict": "replaced", "note": "", "by": card.get("replaced_by", "")}
    return GONE if card.get("status") == "dismissed" else None


def update_card(card_id, change):
    """Re-reads the card and writes it back with `change(card)` applied (the app may have written it meanwhile).
    Returns the card, or None when it is gone or unreadable."""
    try:
        card = json.loads(card_path(card_id).read_text())
    except (OSError, ValueError):
        return None
    if change(card) is not False:
        write_card(card)
    return card


def wait_for_answer(card_id, seconds, session=None):
    deadline = time.time() + seconds
    if seconds > 0:  # the app shows "Claude is waiting for your answer" until then
        waiter = {"session": SESSION if session is None else session, "until": int(deadline)}
        update_card(card_id, lambda c: False if is_answered(c) or (c.get("listening") or {}).get("until", 0) >= waiter["until"] else c.update(listening=waiter))
    while True:
        answer = final_answer(card_id)
        if answer or time.time() >= deadline:
            return answer
        time.sleep(1)


def is_answered(card):
    return bool(card.get("answer")) and not card["answer"].get("draft")


def mark_read(card_id, session, how):
    """Her answer has been handed to a session: the card says so (the app shows "Claude has your answer"), and no
    hook hands it over a second time. A changed answer is a new one: the app writes it without the mark."""
    def change(card):
        if not is_answered(card) or card["answer"].get("read"):
            return False
        card["answer"]["read"] = {"at": int(time.time()), "session": session, "how": how}
        card.pop("listening", None)
    update_card(card_id, change)


def answer_words(card):
    """Her answer to one card, as a session reads it."""
    a = card["answer"]
    verdict = {"good": "Looks good", "needs": "Needs work", "note": "Reply"}.get(a.get("verdict"), a.get("verdict") or "Reply")
    about = " ".join(x for x in (card.get("sku") or "", card.get("title") or "") if x) or card["id"]
    lines = [f'The reviewer answered your QA Studio card "{about}" (id {card["id"]}): {verdict}' + (f': {a["note"]}' if a.get("note") else "")]
    # Since 2026-11-23 she marks each photo on its own and sends them together (the paper plane in the app).
    lines += [f"- {'Looks good' if x.get('verdict') == 'good' else 'Needs work'}: {x.get('path')}" for x in a.get("photos") or []]
    lines += [f"She drew on a photo before answering. Open her marked-up copy: {p}" for p in a.get("marked") or []]
    return "\n".join(lines)


def unread_answers(session):
    """Answered cards this session sent whose answer no session has read yet, oldest first."""
    if not session:
        return []
    return [c for c in reversed(read_cards()) if c.get("kind") == "show" and c.get("session") == session
            and is_answered(c) and not c["answer"].get("read") and c.get("status") != "replaced"]


def hand_over(session, how):
    """The text of every unread answer for this session ("" when there is none), each marked as read."""
    cards = unread_answers(session)
    for c in cards:
        mark_read(c["id"], session, how)
    return "\n\n".join(answer_words(c) for c in cards)


def report(card_id, answer):
    """Exit 0 = answered, 2 = no answer yet, 3 = dismissed without an answer."""
    if answer and answer is not GONE and answer.get("verdict") != "replaced":
        mark_read(card_id, SESSION, "wait")
    print(json.dumps({"id": card_id, "answer": answer}, ensure_ascii=False))
    sys.exit(3 if answer is GONE or (answer or {}).get("verdict") == "replaced" else 0 if answer else 2)


BOARD_NAME = re.compile(r"sheet|grid|board|contact|collage|compar|side.by.side|\bvs\b|before.and.after|montage")
MIN_SIDE = 1000  # px on the short side; deliveries are 2000 x 2847, studio renders at least 1024


def cmd_show(args):
    if not (args.left or args.right or args.photo):
        fail("show needs at least one photo: --left, --right or --photo")
    if not getattr(args, "sheet", False):
        # One photo per file, never a board. A side-by-side composite is wider than it is tall by a lot.
        for p in [args.left, args.right] + list(args.photo or []):
            if not p or not os.path.exists(p):
                continue
            try:
                out = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", p],
                                     capture_output=True, text=True, timeout=20).stdout
                w = int(out.split("pixelWidth:")[1].split()[0]); h = int(out.split("pixelHeight:")[1].split()[0])
            except Exception:
                continue
            if w > 1.3 * h:
                fail(f"{os.path.basename(p)} is {w}x{h}: looks like images stitched side by side. The reviewer wants each "
                     "picture sent on its own (--left / --right / one --photo each). A real wide photo, or a sheet she "
                     "asked for: add --sheet.")
            if BOARD_NAME.search(os.path.basename(p).lower()):
                fail(f"{os.path.basename(p)} is named like a board of several photos. QA Studio compares photos one at a "
                     "time: send each photo on its own at full size (--left / --right / --photo), and put a board in "
                     "your chat reply instead. A sheet she asked for in the app: add --sheet.")
            if min(w, h) < MIN_SIDE and not getattr(args, "small", False):
                fail(f"{os.path.basename(p)} is {w}x{h}: too small to zoom into (under {MIN_SIDE} px on its short "
                     "side). Send the full-size file. Only when no bigger one exists: add --small.")
    text, points = card_words(args)
    card = new_card(args, "show")
    card["text"], card["points"] = text, points
    try:
        for side in ("left", "right"):
            if getattr(args, side):
                card[side] = photo(getattr(args, side), card["id"], side)
        card["photos"] = [photo(p, card["id"], i) for i, p in enumerate(args.photo or [])]
    except SystemExit:
        remove_card(card)  # a photo that failed leaves no downloaded files behind
        raise
    if not card["sku"]:  # still no SKU: the one in a photo's path
        card["sku"] = (skus_in(" ".join([card.get("left", ""), card.get("right", "")] + card["photos"])) or [""])[-1]
    card["front"] = not args.no_front
    if args.replaces:
        replace_cards(card, args.replaces)
    write_card(card)
    if not args.no_open:
        open_app()
    if args.wait is None:
        print(json.dumps({"id": card["id"], "sent": True}))
        return
    report(card["id"], wait_for_answer(card["id"], args.wait))


def replace_cards(card, which):
    """Takes an older unanswered card off her list: --replaces ID, or "last" = this session's newest
    unanswered card about the same product."""
    waiting = [c for c in read_cards() if c.get("kind") == "show" and not c.get("status")
               and not (c.get("answer") and not c["answer"].get("draft"))]
    if which == "last":
        old = [c for c in waiting if card["sku"] and c.get("sku") == card["sku"] and c.get("from") == card["from"]][:1]
    else:
        old = [c for c in waiting if c["id"] == which]
    for c in old:
        c.update(status="replaced", replaced_by=card["id"])
        write_card(c)


def cmd_open(args):
    """Open products in the app next to the reference photo. This Mac: at once, through the qastudio:// link.
    The other Mac: a small request on the desk, which its app acts on within seconds."""
    skus = skus_in(" ".join(args.skus).upper())
    if not skus:
        fail("open needs at least one SKU, like S9000003")
    card = {"id": new_id(), "at": int(time.time()), "kind": "open", "from": this_mac(), "skus": skus, "text": args.text or ""}
    write_card(card)
    if not args.no_open and APP.exists():
        subprocess.run(["open", f"qastudio://open?sku={','.join(skus)}&card={card['id']}"], check=False)
    print(json.dumps({"opened": skus, "names": product_names(skus)}, ensure_ascii=False))


def cmd_name(args):
    """Give products their names: name S9000005 "Black Boots" [S… "name" …]."""
    pairs = dict(zip(args.pairs[::2], args.pairs[1::2]))
    if len(args.pairs) % 2 or not pairs or not all(SKU.fullmatch(s.upper()) for s in pairs):
        fail('name takes pairs: S9000005 "Black Boots" [S… "name" …]')
    give_names({sku.upper(): name for sku, name in pairs.items()})
    print(json.dumps({"named": {sku.upper(): name for sku, name in pairs.items()}}, ensure_ascii=False))


def cmd_link(args):
    """The way to write a SKU in a reply: a link she can click, with the product's name."""
    skus = skus_in(" ".join(args.skus).upper())
    names = product_names(skus)
    for sku in skus:
        print(f"[{sku}{' ' + names[sku] if sku in names else ''}]({LINK}{sku})")


def last_reply(hook):
    """The text of the reply that just ended: from the hook's own input when it carries it, else the
    assistant text after the last thing the user typed in the transcript."""
    if isinstance(hook.get("last_assistant_message"), str):
        return hook["last_assistant_message"]
    try:
        with open(hook.get("transcript_path") or "", "rb") as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 600_000))
            lines = f.read().decode("utf-8", "replace").splitlines()
    except OSError:
        return ""
    texts = []
    for line in reversed(lines):
        try:
            entry = json.loads(line)
        except ValueError:
            continue
        content = (entry.get("message") or {}).get("content")
        blocks = content if isinstance(content, list) else [{"type": "text", "text": content}] if isinstance(content, str) else []
        if entry.get("type") == "user" and any(b.get("type") == "text" for b in blocks if isinstance(b, dict)):
            break  # what the user typed: the reply started after this
        if entry.get("type") == "assistant":
            texts[:0] = [b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text"]
    return "\n".join(texts)


HAND_OVER_RULE = ("Read each answer and act on it now (it is her reply to what you showed her; a drawing shows where). "
                  "If you will show her something again, wait for the answer so it reaches you: "
                  "`qa_show.py answers --id <id> --wait 43200` as a background command.")


def cmd_hook(_args):
    """Run by Claude Code's Stop hook after every reply (hook input as JSON on stdin). (1) Each SKU the reply
    named is listed in the app under "Mentioned in chat". (2) An answer the reviewer gave to a card THIS session sent,
    which no session has read yet, is handed over: the hook keeps the session going with her words as the reason
    (once per answer). It never fails; it prints nothing unless there is such an answer."""
    try:
        hook = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        hook = {}
    note_said(hook)
    try:
        words = hand_over(str(hook.get("session_id") or ""), "stop hook")
        if words:
            print(json.dumps({"decision": "block", "reason": f"{words}\n\n{HAND_OVER_RULE}"}, ensure_ascii=False))
    except Exception:  # a hook must never get in the session's way
        pass


def cmd_inbox(_args):
    """Run by Claude Code's UserPromptSubmit and SessionStart hooks (hook input as JSON on stdin): answers to this
    session's cards that it has not read yet are added to what the session reads next. Prints nothing otherwise."""
    try:
        hook = json.loads(sys.stdin.read() or "{}")
        words = hand_over(str(hook.get("session_id") or ""), "prompt hook")
        if words:
            event = hook.get("hook_event_name") or "UserPromptSubmit"
            print(json.dumps({"hookSpecificOutput": {"hookEventName": event, "additionalContext": f"{words}\n\n{HAND_OVER_RULE}"}}, ensure_ascii=False))
    except Exception:
        pass


AWAIT_SECONDS = int(os.environ.get("QA_AWAIT_SECONDS") or 12 * 3600)


def cmd_await(_args):
    """Run by a PostToolUse hook on Bash that has "asyncRewake": true (hook input as JSON on stdin; the hook runs
    in the background). When the command that just ran was `qa_show.py show`, it waits for her answer to that card
    (12 hours at most) and then exits 2 with her words on stderr: that wakes the session, even an idle one.
    Any other command, a card that is dismissed or replaced, an answer already handed over: exit 0, nothing said."""
    try:
        hook = json.loads(sys.stdin.read() or "{}")
        command = str((hook.get("tool_input") or {}).get("command") or "")
        if not re.search(r"qa_show\.py\S*\s+show\b", command):
            return
        sent = re.search(r"\b\d{8}-\d{6}-[0-9a-f]{6}\b", json.dumps(hook.get("tool_response"), ensure_ascii=False))
        if not sent:
            return
        card_id, session = sent.group(0), str(hook.get("session_id") or "")
        answer = wait_for_answer(card_id, AWAIT_SECONDS, session)
        if not answer or answer is GONE or answer.get("verdict") == "replaced" or answer.get("read"):
            return
        card = update_card(card_id, lambda c: False)
        mark_read(card_id, session, "wake hook")
        words = answer_words(card)
    except Exception:  # a hook must never get in the session's way
        return
    sys.stderr.write(f"{words}\n\n{HAND_OVER_RULE}\n")
    sys.exit(2)


def note_said(hook):
    """Each SKU the reply that just ended named is listed in the app under "Mentioned in chat"."""
    try:
        reply = last_reply(hook)
        skus = skus_in(reply)
        if not skus:
            return
        session = re.sub(r"[^A-Za-z0-9]", "", str(hook.get("session_id", "")))[:12] or "session"
        mac = re.sub(r"[^A-Za-z0-9]", "", this_mac()) or "mac"
        card_id = f"said-{mac}-{session}"
        try:
            card = json.loads(card_path(card_id).read_text())
        except (OSError, ValueError):
            card = {}
        # A link she can click carries the product's name: [S9000005 Black Boots](qastudio://S9000005).
        learned = {m.group(1): m.group(2) for m in re.finditer(r"\[(S\d{6,7})[ :,·-]+([^\]\n]{3,80})" + LINK_IN_REPLY, reply)}
        if learned:
            have = product_names(list(learned))
            give_names({sku: name for sku, name in learned.items() if sku not in have})
        lines = [l.strip(" -*|#>\t") for l in reply.splitlines()]
        now = int(time.time())
        said = {s["sku"]: s for s in card.get("skus", []) if isinstance(s, dict) and s.get("sku")}
        for sku in skus:
            line = next((l for l in lines if sku in l), "")
            line = re.sub(LINK_IN_REPLY + r"[^)]*\)", "]", line).replace("[", "").replace("]", "")  # links back to plain words
            said.pop(sku, None)
            said[sku] = {"sku": sku, "at": now, "text": line[:200]}
        newest = sorted(said.values(), key=lambda s: -s["at"])[:SAID_MAX]
        folder = os.path.basename(str(hook.get("cwd") or "").rstrip("/"))
        write_card({"id": card_id, "at": now, "kind": "said", "from": " · ".join(x for x in (this_mac(), folder) if x),
                    "session": str(hook.get("session_id", "")), "skus": newest})
    except Exception:  # a hook must never get in the session's way
        pass


def cmd_working(args):
    if not args.sku:
        fail("working needs --sku")
    card = new_card(args, "working")
    for old in read_cards():  # one 'working' card per product and Mac
        if old.get("kind") == "working" and old.get("sku") == card["sku"] and old.get("from") == card["from"]:
            remove_card(old)
    card["title"] = card["title"] or card["text"]
    write_card(card)
    print(json.dumps({"id": card["id"], "working": card["sku"]}))


def cmd_done(args):
    sku = (args.sku or "").upper()
    gone = [c for c in read_cards() if c.get("kind") == "working" and (c["id"] == args.id or (sku and c.get("sku") == sku))]
    for card in gone:
        remove_card(card)
    print(json.dumps({"removed": [c["id"] for c in gone]}))


def cmd_answers(args):
    if args.id:
        report(args.id, wait_for_answer(args.id, args.wait or 0))
    cards = [c for c in read_cards() if c.get("kind") in ("show", None) and c.get("answer") and not c["answer"].get("draft")]
    print(json.dumps([{"id": c["id"], "title": c.get("title"), "sku": c.get("sku"), "answer": c["answer"]} for c in cards], indent=1, ensure_ascii=False))


def cmd_marks(args):
    """Photos she drew on: the photo, its marked-up copy (open that one to see what she means), when."""
    sku = (args.sku or "").upper()
    drawings = []
    for f in (DESK.parent / "drawings").glob("*.json"):
        try:
            d = json.loads(f.read_text())
        except (OSError, ValueError):
            continue
        if isinstance(d, dict) and d.get("strokes") and (not sku or sku in str(d.get("path", ""))):
            # "<path>#<version>": drawn on an earlier picture saved under that name; the marked-up copy shows it (2026-11-24)
            photo, _, version = str(d.get("path", "")).partition("#")
            drawings.append({"photo": photo, "marked": d.get("marked") or None, "lines": len(d["strokes"]), "at": d.get("at"),
                             **({"earlier_version": True} if version else {})})
    print(json.dumps(sorted(drawings, key=lambda d: -(d["at"] or 0)), indent=1, ensure_ascii=False))


def cmd_list(_args):
    for c in read_cards():
        if c.get("kind") in ("said", "open", "names"):
            continue
        answer = c.get("answer") or {}
        state = c.get("status") or answer.get("verdict") or ("working" if c.get("kind") == "working" else "seen" if c.get("seen") else "new")
        print(f"{c['id']}  {state:<9}  {c.get('sku', ''):<9}  {c.get('title', '')}")


def main():
    parser = argparse.ArgumentParser(description="Put photos in front of the reviewer in QA Studio and read her answer.",
                                     epilog="Full help: the docstring at the top of this file.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    def common(p):
        p.add_argument("--sku")
        p.add_argument("--title")
        p.add_argument("--text")
        p.add_argument("--link")
        p.add_argument("--from", dest="sender", help="which session this is, in a few words")

    show = sub.add_parser("show")
    common(show)
    show.add_argument("--point", action="append", help='"Where: what", one per spot (see the top of this file)')
    show.add_argument("--left")
    show.add_argument("--right")
    show.add_argument("--photo", action="append")
    show.add_argument("--sheet", action="store_true", help="allow a board or a wide side-by-side image (only when the reviewer asked for a sheet)")
    show.add_argument("--small", action="store_true", help="allow a photo under 1000 px on its short side (only when no bigger file exists)")
    show.add_argument("--wait", type=int, nargs="?", const=600, help="seconds to wait for her answer (600 if no number)")
    show.add_argument("--no-front", action="store_true")
    show.add_argument("--no-open", action="store_true")
    show.add_argument("--replaces", help='the id of an older card this one supersedes, or "last"')
    show.set_defaults(run=cmd_show)

    opener = sub.add_parser("open")
    opener.add_argument("skus", nargs="+")
    opener.add_argument("--text")
    opener.add_argument("--no-open", action="store_true")
    opener.set_defaults(run=cmd_open)

    link = sub.add_parser("link")
    link.add_argument("skus", nargs="+")
    link.set_defaults(run=cmd_link)

    namer = sub.add_parser("name")
    namer.add_argument("pairs", nargs="+")
    namer.set_defaults(run=cmd_name)

    sub.add_parser("hook").set_defaults(run=cmd_hook)
    sub.add_parser("inbox").set_defaults(run=cmd_inbox)
    sub.add_parser("await").set_defaults(run=cmd_await)

    working = sub.add_parser("working")
    common(working)
    working.set_defaults(run=cmd_working)

    done = sub.add_parser("done")
    done.add_argument("--sku")
    done.add_argument("--id")
    done.set_defaults(run=cmd_done)

    answers = sub.add_parser("answers")
    answers.add_argument("--id")
    answers.add_argument("--wait", type=int)
    answers.set_defaults(run=cmd_answers)

    marks = sub.add_parser("marks")
    marks.add_argument("--sku")
    marks.set_defaults(run=cmd_marks)

    sub.add_parser("list").set_defaults(run=cmd_list)

    args = parser.parse_args()
    if args.cmd not in ("hook", "inbox", "await"):  # the hooks stay as light as they can
        prune()
    args.run(args)


if __name__ == "__main__":
    main()
