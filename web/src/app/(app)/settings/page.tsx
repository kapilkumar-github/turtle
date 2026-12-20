"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type AgentName, type Options, type Settings } from "@/lib/api";
import { cn } from "@/lib/utils";

const AGENTS: { id: AgentName; name: string; cli: string; install: string; modelHint: string }[] = [
  { id: "claude", name: "Claude Code", cli: "claude", install: "npm i -g @anthropic-ai/claude-code", modelHint: "For example sonnet, opus or haiku" },
  { id: "codex", name: "Codex", cli: "codex", install: "npm i -g @openai/codex", modelHint: "For example gpt-5-codex" },
  { id: "gemini", name: "Gemini CLI", cli: "gemini", install: "npm i -g @google/gemini-cli", modelHint: "For example gemini-2.5-pro" },
];

export default function SettingsPage() {
  const [saved, setSaved] = useState<Settings | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.settings(), api.options()])
      .then(([s, o]) => {
        setSaved(s);
        setDraft(s);
        setOptions(o);
      })
      .catch((e) => setError(e.message));
  }, []);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const s = await api.saveSettings(draft);
      setSaved(s);
      setDraft(s);
      toast.success("Settings saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl pt-6 md:pt-10">
      <h1 className="font-display text-[34px] leading-tight font-semibold tracking-[-0.03em]">Settings</h1>
      <p className="mt-1 text-muted-foreground">Changes apply to the next interview you start.</p>

      {error && <p className="mt-8 text-destructive">{error}</p>}
      {!draft && !error && <Skeleton className="mt-10 h-72 rounded-xl" />}

      {draft && options && (
        <>
          <Section title="Interviewer" description="The local agent that writes questions, follows up and runs the round.">
            <div role="radiogroup" aria-label="Agent" className="grid gap-2.5">
              {AGENTS.map((a) => {
                const installed = options.agents[a.id];
                const selected = draft.agent === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => set("agent", a.id)}
                    className={cn(
                      "flex items-center gap-4 rounded-xl border px-4 py-3.5 text-left outline-none transition-colors",
                      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                      selected ? "border-primary bg-primary/[0.06]" : "border-border hover:border-foreground/25",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-full border-2",
                        selected ? "border-primary" : "border-muted-foreground/40",
                      )}
                    >
                      {selected && <span className="size-2.5 rounded-full bg-primary" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{a.name}</span>
                      <span className="block truncate font-mono text-[12.5px] text-muted-foreground">
                        {installed ? `${a.cli} found on PATH` : a.install}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                        installed ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {installed ? "Installed" : "Not installed"}
                    </span>
                  </button>
                );
              })}
            </div>
            <Field
              id="agent_model"
              label="Model"
              hint={`Leave empty for the CLI's default. ${AGENTS.find((a) => a.id === draft.agent)?.modelHint}.`}
            >
              <Input id="agent_model" value={draft.agent_model} onChange={(e) => set("agent_model", e.target.value)} placeholder="Default" />
            </Field>
          </Section>

          <Section title="Interviewer voice" description="How the interviewer's speech is made.">
            <div role="radiogroup" aria-label="Voice engine" className="grid gap-2.5 sm:grid-cols-2">
              {(
                [
                  ["kokoro", "Kokoro, on this computer", "Free and offline"],
                  ["openai", "Remote endpoint", "OpenRouter, Chatterbox server, or any OpenAI-style speech API"],
                ] as const
              ).map(([id, name, desc]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={draft.tts_provider === id}
                  onClick={() => set("tts_provider", id)}
                  className={cn(
                    "rounded-xl border px-4 py-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    draft.tts_provider === id ? "border-primary bg-primary/[0.06]" : "border-border hover:border-foreground/25",
                  )}
                >
                  <span className="block font-medium">{name}</span>
                  <span className="block text-sm text-muted-foreground">{desc}</span>
                </button>
              ))}
            </div>

            {draft.tts_provider === "kokoro" ? (
              <Field id="tts_voice" label="Voice">
                <Select
                  value={draft.tts_voice}
                  items={(options.voices.length ? options.voices : [draft.tts_voice]).map((v) => ({ value: v, label: voiceLabel(v) }))}
                  onValueChange={(v) => v && set("tts_voice", v as string)}
                >
                  <SelectTrigger id="tts_voice" className="w-full sm:w-72">
                    <SelectValue placeholder="Choose a voice" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {(options.voices.length ? options.voices : [draft.tts_voice]).map((v) => (
                      <SelectItem key={v} value={v}>
                        {voiceLabel(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : (
              <div className="grid gap-5">
                <Field id="base" label="Endpoint URL" hint="Requests go to {URL}/audio/speech.">
                  <Input
                    id="base"
                    value={draft.openai_tts_base_url}
                    onChange={(e) => set("openai_tts_base_url", e.target.value)}
                    placeholder="https://openrouter.ai/api/v1"
                  />
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="tts_model" label="Model">
                    <Input id="tts_model" value={draft.openai_tts_model} onChange={(e) => set("openai_tts_model", e.target.value)} />
                  </Field>
                  <Field id="tts_voice_remote" label="Voice">
                    <Input id="tts_voice_remote" value={draft.tts_voice} onChange={(e) => set("tts_voice", e.target.value)} />
                  </Field>
                </div>
                <Field
                  id="key"
                  label="API key"
                  hint={saved?.has_openai_tts_api_key ? "A key is saved. Leave empty to keep it." : "Stored only in this computer's local database."}
                >
                  <Input
                    id="key"
                    type="password"
                    autoComplete="off"
                    value={draft.openai_tts_api_key}
                    onChange={(e) => set("openai_tts_api_key", e.target.value)}
                    placeholder={saved?.has_openai_tts_api_key ? "Saved key" : "Optional"}
                  />
                </Field>
              </div>
            )}

            <Field id="speed" label={`Speaking speed: ${draft.tts_speed.toFixed(2)}x`}>
              <input
                id="speed"
                type="range"
                min={0.7}
                max={1.4}
                step={0.05}
                value={draft.tts_speed}
                onChange={(e) => set("tts_speed", Number(e.target.value))}
                className="w-full accent-[var(--primary)] sm:w-72"
              />
            </Field>
          </Section>

          <Section title="Listening" description="Speech recognition runs on this computer with Whisper.">
            <div className="grid gap-5 sm:grid-cols-2">
              <ModelSelect
                id="stt_partial"
                label="Live captions"
                hint="Smaller is faster."
                value={draft.stt_partial_model}
                options={options.stt_models}
                onChange={(v) => set("stt_partial_model", v)}
              />
              <ModelSelect
                id="stt_final"
                label="Final transcript"
                hint="Larger is more accurate. New models download on first use."
                value={draft.stt_final_model}
                options={options.stt_models}
                onChange={(v) => set("stt_final_model", v)}
              />
            </div>
            <Field
              id="silence"
              label={`Pause before the interviewer replies: ${(draft.end_silence_ms / 1000).toFixed(1)}s`}
              hint="Raise it if you get cut off while thinking."
            >
              <input
                id="silence"
                type="range"
                min={500}
                max={3000}
                step={100}
                value={draft.end_silence_ms}
                onChange={(e) => set("end_silence_ms", Number(e.target.value))}
                className="w-full accent-[var(--primary)] sm:w-72"
              />
            </Field>
          </Section>

          <div className="sticky bottom-0 mt-10 flex items-center justify-end gap-3 border-t border-border bg-background/90 py-4 backdrop-blur">
            {dirty && <span className="mr-auto text-sm text-muted-foreground">Unsaved changes</span>}
            <Button variant="ghost" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
              Discard
            </Button>
            <Button disabled={!dirty || saving} onClick={save}>
              {saving && <Loader2 className="animate-spin" />}
              Save changes
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function voiceLabel(id: string) {
  const [prefix, name] = id.split("_");
  const accent = { a: "American", b: "British" }[prefix?.[0] ?? ""] ?? prefix?.toUpperCase();
  const gender = { f: "female", m: "male" }[prefix?.[1] ?? ""] ?? "";
  if (!name) return id;
  return `${name[0].toUpperCase()}${name.slice(1)}, ${accent}${gender ? ` ${gender}` : ""}`;
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 grid gap-6 border-t border-border pt-8 md:grid-cols-[220px_1fr] md:gap-10">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="grid gap-6">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ModelSelect({
  id,
  label,
  hint,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Field id={id} label={label} hint={hint}>
      <Select
        value={value}
        items={options.map((m) => ({ value: m, label: `Whisper ${m}` }))}
        onValueChange={(v) => v && onChange(v as string)}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((m) => (
            <SelectItem key={m} value={m}>
              Whisper {m}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
