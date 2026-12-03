"use client";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Builder } from "@/components/builder/builder";
import { PageHeader } from "@/components/page-header";

export default function PlugInPage() {
  return (
    <>
      <Link href="/lines" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-semibold no-underline">
        <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={2.2} />
        Back to the switchboard
      </Link>
      <PageHeader eyebrow="Plug in an agent · a new jack" title="Wire a new jack" intro="An agent answers for a team or a person. You choose what it may read, what only plain code may touch, and which replies may ever leave it. Plugging in patches no cords: callers still need an owner to open a line." />
      <p className="m-0 text-[13px] text-muted">This page writes nothing. It builds the files you commit: pick a sample or start blank, then download vault-policy.json.</p>
      <Builder />
    </>
  );
}
