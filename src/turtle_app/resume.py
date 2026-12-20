"""Resume intake: extract text, strip contact details, have the agent summarize it."""

import io

from pypdf import PdfReader

from . import agents
from .privacy import redact, redact_obj
from .settings import Settings

MAX_BYTES = 5 * 1024 * 1024
MAX_CHARS = 20000

SYSTEM = """You read software engineers' resumes to prepare a mock interview.
Answer with one JSON object and nothing else.
Never include personal information: no name, email, phone, address, city, date of birth,
or links to LinkedIn, GitHub or any other profile. Refer to the person as "the candidate"
when you must refer to them at all."""

PROMPT = """Summarize this resume as JSON with exactly these keys:
{
  "headline": "one line, e.g. Backend engineer, 6 years, payments and distributed systems",
  "current_role": "title at company, or empty string",
  "experience_years": number or null,
  "summary": "2-3 sentences on what the candidate has done, in third person",
  "skills": ["up to 12 core technical skills"],
  "highlights": ["3-5 concrete achievements, with numbers where the resume has them"],
  "leadership": ["0-4 signals of ownership, mentoring or cross-team work"],
  "focus_areas": ["3-5 topics a hiring manager should probe in this candidate's interview"]
}

Resume:
<<<
{resume}
>>>"""


class ResumeError(ValueError):
    pass


def extract_text(data: bytes, filename: str) -> str:
    if len(data) > MAX_BYTES:
        raise ResumeError("The file is larger than 5 MB. Upload a smaller PDF or text file.")
    name = filename.lower()
    if name.endswith(".pdf"):
        try:
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
        except Exception as e:
            raise ResumeError(f"Could not read the PDF: {e}") from e
    elif name.endswith((".txt", ".md")):
        text = data.decode("utf-8", errors="replace")
    else:
        raise ResumeError("Upload a PDF, .txt or .md file.")
    text = text.strip()
    if len(text) < 200:
        raise ResumeError(
            "Found almost no text in this file. Scanned PDFs are not supported yet; export it as a text PDF."
        )
    return text[:MAX_CHARS]


async def summarize(text: str, settings: Settings) -> dict:
    answer = await agents.ask(
        settings.agent, SYSTEM, PROMPT.replace("{resume}", redact(text)), settings.agent_model
    )
    data = agents.parse_json(answer)
    list_keys = ("skills", "highlights", "leadership", "focus_areas")
    summary = {
        "headline": str(data.get("headline") or ""),
        "current_role": str(data.get("current_role") or ""),
        "experience_years": data.get("experience_years")
        if isinstance(data.get("experience_years"), (int, float))
        else None,
        "summary": str(data.get("summary") or ""),
        **{k: [str(x) for x in data.get(k) or []] for k in list_keys},
    }
    return redact_obj(summary)
