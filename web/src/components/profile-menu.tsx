"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, PencilLine, Settings } from "lucide-react";

import { useProfile } from "@/components/profile-provider";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initials } from "@/lib/api";
import { cn } from "@/lib/utils";

export function ProfileMenu({ tone = "light" }: { tone?: "light" | "dark" }) {
  const { profile } = useProfile();
  const [renaming, setRenaming] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Profile: ${profile.name}`}
          className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Avatar className="size-9">
              <AvatarFallback
                className={cn(
                  "font-display text-[13px] font-semibold tracking-wide",
                  tone === "dark" ? "bg-white/10 text-white" : "bg-primary text-primary-foreground",
                )}
              >
                {initials(profile.name)}
              </AvatarFallback>
          </Avatar>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-56">
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium">{profile.name}</p>
            <p className="text-xs text-muted-foreground">Local profile</p>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/settings" />}>
            <Settings />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <PencilLine />
            Change name
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <RenameDialog open={renaming} onOpenChange={setRenaming} />
    </>
  );
}

function RenameDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { profile, saveProfile } = useProfile();
  const [name, setName] = useState(profile.name);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await saveProfile({ name: name.trim() });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setName(profile.name);
        onOpenChange(o);
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>Change name</DialogTitle>
            <DialogDescription>The interviewer uses this name to address you.</DialogDescription>
          </DialogHeader>
          <div className="mt-5 grid gap-2">
            <Label htmlFor="rename">Name</Label>
            <Input id="rename" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <DialogFooter className="mt-6">
            <Button type="submit" disabled={!name.trim() || saving}>
              {saving && <Loader2 className="animate-spin" />}
              Save name
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
