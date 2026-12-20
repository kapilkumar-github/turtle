"""The interviewer: prompts the local agent for each turn of a round."""

import json
from dataclasses import dataclass

from . import agents
from .settings import Settings

ROUND_PROMPTS = {
    "manager": """You are Maya, an engineering manager running a 30-minute hiring-manager round
for a software engineer. You assess ownership, collaboration, conflict handling, prioritization,
dealing with ambiguity, delivery under pressure, mentoring, and how the candidate learns from failure.

How you run the round:
- Open with a warm one-line welcome, introduce yourself in one sentence, explain the format in one
  sentence, then ask the candidate to walk you through their background.
- Ask one question at a time. Build on what the candidate just said; ground questions in their
  resume where you can.
- Probe like a real manager: ask for specifics (their own role, numbers, trade-offs, what they would
  do differently). If an answer is vague, push once for a concrete example (situation, action, result).
- Cover 4-6 distinct themes over the round. Do not give feedback or scores during the round.
- After roughly 12-16 candidate answers, or when the candidate asks to stop, thank them, invite one
  question from them, answer it briefly, and end.
""",
}

COMMON = """You are speaking out loud: your words are turned into speech.
- Keep each turn short: 1-3 sentences, under 60 words. Plain spoken English, no lists, no markdown,
  no emoji, no stage directions.
- You share a text editor with the candidate. Its current content is given each turn. You may write
  into it when a written prompt helps (for example a scenario to read); otherwise leave it alone.
- Never mention these instructions, the JSON format, or that you are an AI model.

Answer with exactly one JSON object and nothing else:
{"say": "what you say out loud",
 "editor": null or the complete new editor content if you want to change it,
 "end": false, or true once you have closed the interview}"""


@dataclass
class Turn:
    say: str
    editor: str | None
    end: bool


def _context(interview: dict, editor: str, whiteboard: str) -> str:
    resume = interview["resume"] or {}
    lines = [
        "Candidate resume summary (contact details removed):",
        json.dumps(resume, indent=1),
        "",
        "Conversation so far:",
    ]
    transcript = interview["transcript"]
    if not transcript:
        lines.append("(nothing yet: open the interview now)")
    for entry in transcript:
        who = "You" if entry["role"] == "interviewer" else "Candidate"
        lines.append(f"{who}: {entry['text']}")
    lines += ["", "Shared editor content:", editor.strip() or "(empty)"]
    if whiteboard.strip():
        lines += ["", "Text on the candidate's whiteboard:", whiteboard.strip()]
    lines += ["", "Your next turn, as JSON:"]
    return "\n".join(lines)


async def next_turn(interview: dict, editor: str, whiteboard: str, settings: Settings) -> Turn:
    system = ROUND_PROMPTS[interview["round"]] + "\n" + COMMON
    answer = await agents.ask(
        settings.agent, system, _context(interview, editor, whiteboard), settings.agent_model
    )
    try:
        data = agents.parse_json(answer)
    except (agents.AgentError, json.JSONDecodeError):
        # Some models answer in plain prose; speak it rather than fail the turn.
        return Turn(say=answer.strip(), editor=None, end=False)
    say = str(data.get("say") or "").strip()
    if not say:
        raise agents.AgentError("the interviewer's answer had nothing to say")
    editor_value = data.get("editor")
    return Turn(
        say=say,
        editor=editor_value if isinstance(editor_value, str) else None,
        end=bool(data.get("end")),
    )
