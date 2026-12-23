import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CatalogueImporter } from "@/components/admin/catalogue-importer";
import { Card, OwnerOnly, PageTitle } from "@/components/admin/ui";
import { requireOwnerPage } from "@/lib/admin/session";

export const metadata: Metadata = { title: "Import products" };

async function Importer() {
  if (!(await requireOwnerPage())) return <OwnerOnly />;
  return (
    <div className="space-y-4">
      <p><Link href="/admin/products">← Products</Link></p>
      <PageTitle>Import products</PageTitle>
      <Card>
        <p>
          Choose the catalogue file (<code>Lumie-catalogue.zip</code>). Keep this page open until it says Done: it uploads
          every photo, then adds the products with their prices. New products are on sale straight away and marked
          &ldquo;photo permission needed&rdquo; until you confirm it for each product.
        </p>
      </Card>
      <Card>
        <CatalogueImporter />
      </Card>
    </div>
  );
}

export default function ImportPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading…</p>}>
      <Importer />
    </Suspense>
  );
}
