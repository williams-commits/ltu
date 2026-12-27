"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { appPath } from "@/lib/app-path";

export function UltBrand({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`ult-brand-lockup ${compact ? "ult-brand-lockup-compact" : ""}`} aria-hidden="true">
      <span className="ult-brand-word-crop">
        <Image className="ult-brand-word" src={appPath("/ultra-logo.png")} alt="" width={480} height={158} loading="eager" />
      </span>
      <Image className="ult-brand-flame" src={appPath("/ult-flame-v2.svg")} alt="" width={112} height={119} loading="eager" unoptimized />
    </span>
  );
}

export function AppHeader({
  brand,
  actions,
  className = "",
}: {
  brand: ReactNode;
  actions: ReactNode;
  className?: string;
}) {
  return (
    <header className={`app-header unified-app-header ${className}`}>
      <div className="unified-app-header-brand">{brand}</div>
      <div className="header-actions unified-app-header-actions">{actions}</div>
    </header>
  );
}

export function PageHeader({
  title,
  onBack,
  right,
  className = "",
  titleId,
}: {
  title: ReactNode;
  onBack: (() => void) | string;
  right?: ReactNode;
  className?: string;
  titleId?: string;
}) {
  return (
    <header className={`screen-header unified-page-header ${className}`}>
      {typeof onBack === "string" ? (
        <Link className="icon-button unified-header-back" aria-label="Go back" href={onBack}><ArrowLeft size={23} /></Link>
      ) : (
        <button className="icon-button unified-header-back" aria-label="Go back" onClick={onBack}>
          <ArrowLeft size={23} />
        </button>
      )}
      <h1 id={titleId}>{title}</h1>
      {right ?? <span className="screen-header-spacer" />}
    </header>
  );
}
