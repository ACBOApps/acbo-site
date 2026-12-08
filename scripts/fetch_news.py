"""Κατεβάζει τα RSS του Taxheaven και γράφει το news.json (μόνο τίτλος, σύντομη περίληψη, σύνδεσμος).
Δεν αντιγράφεται το πλήρες περιεχόμενο, σύμφωνα με τους όρους του Taxheaven.
Τρέχει αυτόματα από το GitHub Actions. Αν ένα feed αποτύχει, κρατιούνται τα προηγούμενα στοιχεία του."""
import json, re, sys, html, unicodedata, urllib.request
SAFE_LINK = re.compile(r"^https://[^\s\"'<>]+$")  # σύνδεσμος χωρίς κενά/εισαγωγικά/<>
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime
from datetime import datetime

BASE = "https://www.taxheaven.gr/bibliothiki/soft/xml/"
FEEDS = [("new", "Νέα & Ειδήσεις", "soft_new.xml"),
         ("law", "Αποφάσεις & Εγκύκλιοι", "soft_law.xml"),
         ("dat", "Φορολογικό ημερολόγιο", "soft_dat.xml")]
PER_FEED = 5
OUT = "news.json"

def clean(t, n):
    t = html.unescape(re.sub(r"<[^>]+>", " ", t or ""))
    t = re.sub(r"\s+", " ", t).strip()
    if len(t) > n:
        t = t[:n].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
    return t

def to_iso(s):
    s = (s or "").strip()
    try:
        return parsedate_to_datetime(s).date().isoformat()
    except Exception:
        pass
    for f in ("%Y-%m-%d", "%d/%m/%Y", "%Y-%m-%dT%H:%M:%S"):
        try:
            return datetime.strptime(s[:19] if "T" in f else s[:10], f).date().isoformat()
        except Exception:
            pass
    return datetime.utcnow().date().isoformat()

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; ACBO-site-news/1.0; +https://www.acbo.gr)"})
    return urllib.request.urlopen(req, timeout=30).read()

try:
    old = json.load(open(OUT, encoding="utf-8")).get("items", [])
except Exception:
    old = []

DL_OUT = "deadlines.json"

def write_deadlines(root):
    """Όλες οι προσεχείς προθεσμίες του φορολογικού ημερολογίου: μόνο τίτλος, ημερομηνία, σύνδεσμος."""
    today = datetime.utcnow().date().isoformat()
    dl, seen = [], set()
    for it in root.iter("item"):
        title = clean(it.findtext("title"), 160)
        link = (it.findtext("link") or "").strip()
        date = to_iso(it.findtext("pubDate") or it.findtext("date"))
        if not title or not link.startswith("https://www.taxheaven.gr/") or not SAFE_LINK.match(link) or date < today or link in seen:
            continue
        seen.add(link)
        dl.append({"title": title, "date": date, "link": link})
    dl.sort(key=lambda i: (i["date"], i["title"]))
    dl = dl[:80]
    if not dl:
        print("deadlines: κανένα προσεχές, κρατιέται το παλιό αρχείο")
        return
    try:
        same = json.load(open(DL_OUT, encoding="utf-8")).get("items") == dl
    except Exception:
        same = False
    if not same:
        json.dump({"source": "Taxheaven.gr – Φορολογικό ημερολόγιο", "items": dl,
                   "updated": datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")},
                  open(DL_OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("deadlines:", len(dl))

# ---- Πιθανά επιδοτούμενα προγράμματα: αυτόματη συλλογή από τα ίδια feeds (μόνο τίτλος, σύντομη περίληψη, σύνδεσμος) ----
PR_OUT = "programs.json"
PR_DAYS = 180   # πόσο κρατιούνται οι ειδήσεις
PR_MAX = 120
def norm(t):
    t = unicodedata.normalize("NFD", (t or "").lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn").replace("ς", "σ")
PR_INC = re.compile(r"επιδοτ|επιχορηγ|\bεσπα\b|χρηματοδοτ\w* (προγραμμ|εργαλει|επιχειρ|επενδ|μμε|σχεδι)|αναπτυξιακ\w* νομ|ταμει\w* ανακαμψ|εξοικονομ|κρατικ\w* ενισχυσ|de minimis"
                    r"|προγραμμα\w* (απασχολησ|επιχειρηματικ|ενισχυσ|καταρτισ|επιδοτ)|voucher|ενισχυσ\w* (των |της )?(επιχειρ|μικρ|νε|υφισταμ|ιδρυσ|λειτουργ|αγροτ)"
                    r"|επενδυτικ\w* σχεδι|προσκλησ\w* .{0,40}(υποβολ|επιχειρ|προτασ)|δραση\w* .{0,40}(επιχειρ|ενισχυσ|μμε)|συστηματα αποθηκευσ|\bδυπα\b.{0,80}(προγραμμ|επιχορηγ|αιτησ|δραση|voucher|καταρτισ|θεσε)|(προγραμμ|επιχορηγ|αιτησ|δραση|voucher|καταρτισ|θεσε)\w*.{0,80}\bδυπα\b|ενιαι\w* αιτησ\w* ενισχυσ|αγροτικ\w* ενισχυσ")
PR_EXC = re.compile(r"επιδομα|συνταξ|φορολογικ\w* δηλωσ\w* (φυσικ|νομικ)|τροποποιητικ\w* δηλωσ|δηλωσ\w* φορολογιασ|χρηματοδοτικ\w* ιδρυματ|ενοικιου|εισφορ\w* .{0,30}χορηγησ|διαβιβασ\w* στην α\.?α\.?δ\.?ε")
pr_pool = []
def collect_programs(root, key, label):
    today = datetime.utcnow().date().isoformat()
    for it in root.iter("item"):
        title = clean(it.findtext("title"), 180)
        link = (it.findtext("link") or "").strip()
        if not title or not link.startswith("https://www.taxheaven.gr/") or not SAFE_LINK.match(link):
            continue
        desc = clean(it.findtext("description"), 220)
        n = norm(title + " " + desc)
        if not PR_INC.search(n) or PR_EXC.search(n):
            continue
        date = to_iso(it.findtext("pubDate") or it.findtext("date"))
        if key == "dat" and date < today:
            continue
        pr_pool.append({"feed": key, "source": label, "title": title, "summary": desc, "link": link, "date": date})

# ---- Ανοιχτά προγράμματα ΔΥΠΑ (δημόσια σελίδα, robots.txt: Allow all). Μόνο τίτλος και σύνδεσμος, μόνο όσα είναι «Ανοιχτό πρόγραμμα» ----
DYPA = "https://www.dypa.gov.gr/active-employment-policies"
DY_RE = re.compile(r'<div class="prog"><div class="status (open|closed)[^"]*">.*?<span class="name">(.*?)</span><a href="(https://www\.dypa\.gov\.gr/active-employment-policies/[^"\s<>]+)" class="progLink"', re.S)
def fetch_retry(url, tries=3):
    import time
    last = None
    for k in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
                                                       "Accept": "text/html,application/xhtml+xml", "Accept-Language": "el-GR,el;q=0.9,en;q=0.5"})
            return urllib.request.urlopen(req, timeout=60).read()
        except Exception as e:
            last = e
            time.sleep(5 * (k + 1))
    raise last

DY_WORKER = "https://acbo-forms.cold-poetry-1424.workers.dev/dypa"
def dypa_via_worker():
    """Η ΔΥΠΑ δεν απαντά στους servers του GitHub: τα ζητάμε από τον Cloudflare Worker του site."""
    try:
        d = json.loads(fetch_retry(DY_WORKER, tries=2).decode("utf-8"))
    except Exception as e:
        print("ΔΥΠΑ μέσω Worker: αποτυχία", e, file=sys.stderr); return None
    if not d.get("ok"):
        print("ΔΥΠΑ μέσω Worker: καμία απάντηση από ΔΥΠΑ", file=sys.stderr); return None
    got = [{"feed": "dypa", "source": "ΔΥΠΑ", "title": clean(i.get("title"), 200), "summary": "", "link": i.get("link", "")}
           for i in d.get("items", []) if isinstance(i, dict) and str(i.get("link", "")).startswith("https://www.dypa.gov.gr/active-employment-policies/") and SAFE_LINK.match(i.get("link", ""))]
    print("ΔΥΠΑ μέσω Worker: ανοιχτά προγράμματα", len(got))
    return got

def fetch_dypa():
    got, seen_pages = [], set()
    for pg in range(1, 21):
        try:
            h = fetch_retry(DYPA + ("?page=%d" % pg if pg > 1 else ""), tries=1 if pg == 1 else 2).decode("utf-8", "replace")
        except Exception as e:
            print("ΔΥΠΑ: αποτυχία σελίδας", pg, e, file=sys.stderr)
            return dypa_via_worker() if pg == 1 else got
        rows = DY_RE.findall(h)
        key = tuple(r[2] for r in rows)
        if not rows or key in seen_pages:
            break
        seen_pages.add(key)
        for st, name, link in rows:
            if st == "open" and SAFE_LINK.match(link):
                got.append({"feed": "dypa", "source": "ΔΥΠΑ", "title": clean(name, 200), "summary": "", "link": link})
    print("ΔΥΠΑ: ανοιχτά προγράμματα", len(got))
    return got

def write_programs():
    from datetime import timedelta
    try:
        old = json.load(open(PR_OUT, encoding="utf-8")).get("items", [])
    except Exception:
        old = []
    cut = (datetime.utcnow().date() - timedelta(days=PR_DAYS)).isoformat()
    today = datetime.utcnow().date().isoformat()
    dy = None
    try:
        dy = fetch_dypa()
    except Exception as e:
        print("ΔΥΠΑ: σφάλμα", e, file=sys.stderr)
    old_dy = {i["link"]: i for i in old if isinstance(i, dict) and i.get("feed") == "dypa"}
    ok = lambda i: PR_INC.search(norm(i.get("title", "") + " " + i.get("summary", ""))) and not PR_EXC.search(norm(i.get("title", "") + " " + i.get("summary", "")))
    by = {i["link"]: i for i in old if isinstance(i, dict) and i.get("link") and i.get("feed") != "dypa" and ok(i)}
    if dy is None:            # η ΔΥΠΑ δεν απάντησε: κρατάμε τα προηγούμενα
        by.update(old_dy)
    else:                     # μόνο όσα είναι ανοιχτά τώρα, με την ημερομηνία που πρωτοεμφανίστηκαν
        for i in dy:
            by[i["link"]] = {**i, "date": old_dy.get(i["link"], {}).get("date", today)}
    for i in pr_pool:
        by[i["link"]] = {**by.get(i["link"], {}), **i}
    keep = [i for i in by.values() if i.get("feed") == "dypa" or (i["date"] >= today if i.get("feed") == "dat" else i["date"] >= cut)]
    keep.sort(key=lambda i: i["date"], reverse=True)
    keep = keep[:PR_MAX]
    if keep == old:
        print("programs: καμία αλλαγή", len(keep)); return
    json.dump({"source": "Taxheaven.gr", "items": keep, "updated": datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")},
              open(PR_OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("programs:", len(keep))

items = []
for key, label, fn in FEEDS:
    try:
        root = ET.fromstring(fetch(BASE + fn))
        got = []
        for it in root.iter("item"):
            title = clean(it.findtext("title"), 150)
            link = (it.findtext("link") or "").strip()
            if not title or not SAFE_LINK.match(link):
                continue
            got.append({"feed": key, "source": label, "title": title,
                        "summary": clean(it.findtext("description"), 140),
                        "link": link, "date": to_iso(it.findtext("pubDate") or it.findtext("date"))})
            if len(got) >= PER_FEED:
                break
        if not got:
            raise ValueError("κενό feed")
        if key == "dat":
            write_deadlines(root)
        collect_programs(root, key, label)
        items += got
        print("OK", fn, len(got))
    except Exception as e:
        print("ΑΠΟΤΥΧΙΑ", fn, e, file=sys.stderr)
        items += [i for i in old if i.get("feed") == key]

try:
    write_programs()
except Exception as e:
    print("programs: σφάλμα", e, file=sys.stderr)

items.sort(key=lambda i: i["date"], reverse=True)
new = {"source": "Taxheaven.gr", "items": items}
try:
    same = json.load(open(OUT, encoding="utf-8")).get("items") == items
except Exception:
    same = False
if not same:
    json.dump({**new, "updated": datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("γράφτηκε", OUT, len(items))
else:
    print("καμία αλλαγή")
