"""
يحدّث بيانات الأسئلة الشائعة لمحركات البحث (FAQPage) داخل index.html
من الأسئلة المكتوبة فعليًا في الصفحة، حتى تبقى متطابقة دائمًا.

شغّله بعد أي تعديل على الأسئلة:
    python tools/build_faq_schema.py
(هذا المجلد للأدوات فقط ولا يلزم رفعه على الاستضافة)
"""
import html
import json
import re
import sys
from pathlib import Path

# حتى يطبع العربي صح في طرفية ويندوز
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

INDEX = Path(__file__).resolve().parent.parent / "index.html"
START = '<script type="application/ld+json" id="faq-schema">'


def text_of(fragment: str) -> str:
    plain = re.sub(r"<[^>]+>", "", fragment)
    return re.sub(r"\s+", " ", html.unescape(plain)).strip()


def main() -> None:
    page = INDEX.read_text(encoding="utf-8")
    items = re.findall(
        r'<details class="faq-item[^"]*"[^>]*>\s*<summary>(.*?)</summary>\s*'
        r'<div class="faq-answer">(.*?)</div>\s*</details>',
        page, flags=re.S,
    )
    if not items:
        raise SystemExit("ما لقيت أسئلة في الصفحة")

    data = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": [
            {
                "@type": "Question",
                "name": text_of(q),
                "acceptedAnswer": {"@type": "Answer", "text": text_of(a)},
            }
            for q, a in items
        ],
    }
    block = START + "\n" + json.dumps(data, ensure_ascii=False, indent=2) + "\n  </script>"

    if START in page:
        page = re.sub(re.escape(START) + r".*?</script>", lambda _: block, page, count=1, flags=re.S)
    else:
        page = page.replace("</head>", "  " + block + "\n</head>", 1)

    INDEX.write_text(page, encoding="utf-8")
    print(f"تم تحديث {len(items)} سؤال")


if __name__ == "__main__":
    main()
