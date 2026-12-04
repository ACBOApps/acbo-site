"""Ενημερώνει το videos.json από το δημόσιο RSS του καναλιού YouTube της ACBO.
- Προσθέτει τα νέα βίντεο και ενημερώνει τις προβολές των υπαρχόντων.
- Δεν σβήνει παλαιότερα βίντεο που δεν εμφανίζονται πια στο RSS (το RSS δίνει μόνο τα 15 πιο πρόσφατα).
- Ταξινομεί από το νεότερο στο παλαιότερο, ώστε τα δύο πρώτα να είναι πάντα τα δύο πιο πρόσφατα.
- Αν το RSS δεν απαντήσει ή έρθει άδειο, δεν αλλάζει τίποτα.
Δεν χρειάζεται κλειδί API.
"""
import json, os, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from zoneinfo import ZoneInfo

CHANNEL_ID = "UCangY7-jNcgUGDf6qt3mPkw"  # youtube.com/@Acbosocial
URL = "https://www.youtube.com/feeds/videos.xml?channel_id=" + CHANNEL_ID
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015",
      "media": "http://search.yahoo.com/mrss/"}
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(here, "videos.json")

try:
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (acbo-site)"})
    root = ET.fromstring(urllib.request.urlopen(req, timeout=30).read())
except Exception as e:
    print("Το RSS του YouTube δεν απάντησε, καμία αλλαγή:", e)
    sys.exit(0)

feed = []
for e in root.findall("a:entry", NS):
    vid = (e.findtext("yt:videoId", "", NS) or "").strip()
    title = (e.findtext("a:title", "", NS) or "").strip()
    pub = e.findtext("a:published", "", NS)
    st = e.find("media:group/media:community/media:statistics", NS)
    if not (len(vid) == 11 and title and pub):
        continue
    day = datetime.fromisoformat(pub.replace("Z", "+00:00")).astimezone(ZoneInfo("Europe/Athens")).strftime("%Y-%m-%d")
    feed.append({"id": vid, "t": title, "p": day, "v": int(st.get("views", 0)) if st is not None else 0})

if not feed:
    print("Άδειο RSS, καμία αλλαγή")
    sys.exit(0)

old = json.load(open(path, encoding="utf-8"))
by_id = {v["id"]: dict(v) for v in old}
for f in feed:
    if f["id"] in by_id:
        cur = by_id[f["id"]]
        cur["t"] = f["t"]
        cur["v"] = max(cur.get("v", 0), f["v"])
    else:
        by_id[f["id"]] = f
        print("Νέο βίντεο:", f["p"], f["t"])
new = sorted(by_id.values(), key=lambda v: v["p"], reverse=True)

if new != old:
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("[\n" + ",\n".join("  " + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for v in new) + "\n]\n")
    print("videos.json ενημερώθηκε:", len(new), "βίντεο")
else:
    print("Καμία αλλαγή στα βίντεο")
