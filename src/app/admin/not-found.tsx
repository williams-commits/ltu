import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminNotFound() {
  return (
    <main className="admin-console admin-not-found">
      <section className="admin-not-found-card" aria-labelledby="admin-not-found-title">
        <span className="admin-kicker"><ShieldAlert size={15} aria-hidden="true" /> 404 · WALLET WORKSPACE</span>
        <h1 id="admin-not-found-title">Page not found</h1>
        <p>This wallet workspace or page is not available.</p>
        <Button asChild variant="outline">
          <Link href="/"><ArrowLeft size={15} aria-hidden="true" /> Return to wallet</Link>
        </Button>
      </section>
    </main>
  );
}
