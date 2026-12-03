"use client";
import { Builder } from "@/components/builder/builder";
import { PageHeader } from "@/components/page-header";

export default function PlugInPage() {
  return (
    <>
      <PageHeader eyebrow="Plug in an agent" title="Wire a new jack" intro="Build the files that describe an agent; nothing is saved until you commit them." />
      <Builder />
    </>
  );
}
