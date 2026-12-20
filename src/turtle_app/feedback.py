"""Post-interview feedback: the agent scores each question and the round's competencies."""

import json

from . import agents
from .privacy import redact_obj
from .settings import Settings

SCALE = """Score every item on this 1-5 scale:
1 = no real answer, or a red flag
2 = vague or generic; little evidence of what the candidate personally did
3 = solid; some specifics, but clear gaps (missing outcome, trade-offs or own role)
4 = strong; specific, owns the work, explains trade-offs and results
5 = exceptional; what you'd expect from a strong senior hire
Use the whole scale. Do not inflate: most answers in a typical interview are 2-4."""

COMPETENCIES = {
    "manager": [
        "Ownership",
        "Collaboration and conflict",
        "Prioritization and judgment",
        "Communication",
        "Growth and self-awareness",
    ],
}

VERDICTS = ["strong_no_hire", "no_hire", "lean_no_hire", "lean_hire", "hire", "strong_hire"]

SYSTEM = """You are an experienced engineering hiring manager writing feedback for a candidate after
a mock interview. Be candid, specific and kind: name what the candidate actually said, and say exactly
what would make each answer stronger. Write to the candidate as "you".
Answer with exactly one JSON object and nothing else."""

PROMPT = """Round: {round}

{scale}

Competencies to score: {competencies}

Return JSON with exactly these keys:
{{
  "summary": "3-4 sentences: overall impression, biggest strength, biggest gap",
  "verdict": one of {verdicts},
  "competencies": [{{"name": "<one of the competencies above>", "score": 1-5, "note": "one sentence of evidence"}}],
  "questions": [
    {{
      "question": "the interviewer's question, in one short sentence",
      "answer_summary": "what you said, in 1-2 sentences",
      "score": 1-5,
      "went_well": ["0-3 short points"],
      "improve": ["1-3 short, concrete points"],
      "stronger_answer": "1-2 sentences describing what a 5/5 answer would have covered"
    }}
  ],
  "strengths": ["2-4 strengths shown across the interview"],
  "improvements": [{{"area": "short name", "why": "what in the interview showed this", "how": "one concrete way to practise"}}]
}}

Rules:
- One entry in "questions" per main question the interviewer asked; fold follow-ups into it.
  Skip greetings, logistics, and the candidate's own questions at the end.
- Only score questions the candidate actually answered.
- List "improvements" most important first, 2-4 of them.
- Never include the candidate's name or contact details.

Candidate background (contact details removed):
{resume}

Transcript:
{transcript}
{notes}"""


class FeedbackError(RuntimeError):
    pass


def has_answers(interview: dict) -> bool:
    return any(t["role"] == "candidate" for t in interview["transcript"])


def _score(v) -> int:
    try:
        return max(1, min(5, round(float(v))))
    except (TypeError, ValueError):
        return 1


def _strs(v, limit: int) -> list[str]:
    return [str(x).strip() for x in (v or []) if str(x).strip()][:limit] if isinstance(v, list) else []


def _normalize(data: dict, competencies: list[str]) -> dict:
    by_name = {
        str(c.get("name", "")).strip().lower(): c
        for c in data.get("competencies") or []
        if isinstance(c, dict)
    }
    comps = []
    for name in competencies:
        c = by_name.get(name.lower())
        if c:
            comps.append({"name": name, "score": _score(c.get("score")), "note": str(c.get("note") or "")})
    questions = [
        {
            "question": str(q.get("question") or "").strip(),
            "answer_summary": str(q.get("answer_summary") or "").strip(),
            "score": _score(q.get("score")),
            "went_well": _strs(q.get("went_well"), 3),
            "improve": _strs(q.get("improve"), 3),
            "stronger_answer": str(q.get("stronger_answer") or "").strip(),
        }
        for q in data.get("questions") or []
        if isinstance(q, dict) and str(q.get("question") or "").strip()
    ]
    if not questions:
        raise FeedbackError("The agent's feedback had no scored questions. Try again.")
    improvements = [
        {"area": str(i.get("area") or "").strip(), "why": str(i.get("why") or ""), "how": str(i.get("how") or "")}
        for i in data.get("improvements") or []
        if isinstance(i, dict) and str(i.get("area") or "").strip()
    ][:4]
    # The overall score is computed here, not by the model, so it always matches the parts.
    scored = [c["score"] for c in comps] or [q["score"] for q in questions]
    verdict = data.get("verdict") if data.get("verdict") in VERDICTS else None
    return redact_obj(
        {
            "overall": round(sum(scored) / len(scored), 1),
            "verdict": verdict,
            "summary": str(data.get("summary") or "").strip(),
            "competencies": comps,
            "questions": questions,
            "strengths": _strs(data.get("strengths"), 4),
            "improvements": improvements,
        }
    )


async def generate(interview: dict, settings: Settings) -> dict:
    competencies = COMPETENCIES[interview["round"]]
    lines = [
        f"{'Interviewer' if t['role'] == 'interviewer' else 'Candidate'}: {t['text']}"
        for t in interview["transcript"]
    ]
    notes = ""
    if interview["editor"].strip():
        notes += f"\nShared editor at the end:\n{interview['editor'].strip()}\n"
    if interview["whiteboard"].strip():
        notes += f"\nText on the whiteboard:\n{interview['whiteboard'].strip()}\n"
    prompt = PROMPT.format(
        round=interview["round"],
        scale=SCALE,
        competencies=", ".join(competencies),
        verdicts=", ".join(VERDICTS),
        resume=json.dumps(interview["resume"] or {}, indent=1),
        transcript="\n".join(lines),
        notes=notes,
    )
    answer = await agents.ask(settings.agent, SYSTEM, prompt, settings.agent_model)
    try:
        data = agents.parse_json(answer)
    except (agents.AgentError, json.JSONDecodeError) as e:
        raise FeedbackError(f"The agent's feedback was not valid JSON: {e}") from e
    return _normalize(data, competencies)
