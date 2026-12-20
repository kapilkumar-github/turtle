"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";

import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError, type Profile } from "@/lib/api";

type Ctx = { profile: Profile; saveProfile: (p: Profile) => Promise<void> };
const ProfileContext = createContext<Ctx | null>(null);

export function useProfile() {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error("useProfile must be used inside ProfileProvider");
  return ctx;
}

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; profile: Profile | null };

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const [load, setLoad] = useState<Load>({ status: "loading" });

  const fetchProfile = useCallback(() => {
    api
      .profile()
      .then((profile) => setLoad({ status: "ready", profile }))
      .catch((e: unknown) =>
        setLoad({ status: "error", message: e instanceof ApiError ? e.message : "Something went wrong." }),
      );
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const saveProfile = useCallback(async (p: Profile) => {
    const profile = await api.saveProfile(p);
    setLoad({ status: "ready", profile });
  }, []);

  if (load.status === "loading") {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }
  if (load.status === "error") {
    return (
      <div className="grid min-h-dvh place-items-center px-6">
        <div className="max-w-sm text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight">Turtle isn&apos;t running</h1>
          <p className="mt-2 text-muted-foreground">{load.message}</p>
          <Button
            className="mt-6"
            onClick={() => {
              setLoad({ status: "loading" });
              fetchProfile();
            }}
          >
            Try again
          </Button>
        </div>
      </div>
    );
  }
  if (!load.profile) return <Welcome onSave={saveProfile} />;

  return (
    <ProfileContext.Provider value={{ profile: load.profile, saveProfile }}>{children}</ProfileContext.Provider>
  );
}

function Welcome({ onSave }: { onSave: (p: Profile) => Promise<void> }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your name.");
      setSaving(false);
    }
  }

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-6">
      <ShellPattern />
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-[420px]"
      >
        <BrandMark className="size-11" />
        <h1 className="mt-8 font-display text-[40px] leading-[1.05] font-semibold tracking-[-0.03em] text-balance">
          Practice the interview before it counts.
        </h1>
        <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
          Turtle runs mock interviews on your machine with your own coding agent. Nothing leaves this computer
          except what your agent sends.
        </p>
        <div className="mt-10 grid gap-2">
          <Label htmlFor="name">What should the interviewer call you?</Label>
          <Input
            id="name"
            autoFocus
            autoComplete="given-name"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            className="h-12 text-base"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
        <Button type="submit" size="lg" className="mt-5 h-12 w-full text-base" disabled={!name.trim() || saving}>
          {saving && <Loader2 className="animate-spin" />}
          Continue
        </Button>
      </motion.form>
    </main>
  );
}

/** Faint hexagon field behind the welcome form. */
function ShellPattern() {
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 size-full text-border" preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id="hex" width="56" height="97" patternUnits="userSpaceOnUse" patternTransform="scale(1.1)">
          <path
            d="M28 0 L56 16.2 L56 48.5 L28 64.7 L0 48.5 L0 16.2 Z M28 64.7 L28 97"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          />
        </pattern>
        <radialGradient id="fade" cx="50%" cy="45%" r="60%">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.55" stopColor="white" stopOpacity="0.2" />
          <stop offset="1" stopColor="white" stopOpacity="1" />
        </radialGradient>
        <mask id="m">
          <rect width="100%" height="100%" fill="url(#fade)" />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill="url(#hex)" mask="url(#m)" opacity="0.7" />
    </svg>
  );
}
