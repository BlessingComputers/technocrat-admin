"use client";

import { useState } from "react";
import Link from "next/link";
import PageContainer from "@/components/layouts/page-container";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { AppIcon } from "@/components/shared/app-icon";
import { usePermissions } from "@/lib/auth/use-permissions";
import {
  useUploaderAnalytics,
  useUploaderProducts,
  useUploaderParts,
  useUploaderUpdates,
} from "../api/analytics.queries";
import { useUploaderDetailFilters } from "../hooks/use-uploader-detail-filters";
import { UploaderDateRange } from "./uploader-date-range";
import { UploaderDetailHeader } from "./uploader-detail-header";
import { UploaderItemsTabs } from "./uploader-items-tabs";
import { UploaderItemsList } from "./uploader-items-list";
import { UploaderUpdatesList } from "./uploader-updates-list";
import { CatalogItemSheet } from "@/components/shared/catalog-item-sheet";
import type { CatalogItemRef, UploaderItem } from "../types/upload-analytics";

/** Per-uploader drill-down (route `/uploads/[staffId]`): header stats plus
 * the actual products and parts they created or updated in the selected window. */
export function UploaderDetailView({ staffId }: { staffId: string }) {
  const { range, tab, page, setRange, setTab, setPage } =
    useUploaderDetailFilters();
  const { canAnyInGroup } = usePermissions();
  const [openItem, setOpenItem] = useState<CatalogItemRef | null>(null);

  const report = useUploaderAnalytics({
    startDate: range.startDate,
    endDate: range.endDate,
    staffId,
  });
  const uploader = report.data?.uploaders?.[0];

  const itemsParams = {
    staffId,
    startDate: range.startDate,
    endDate: range.endDate,
    page,
  };
  const productsQuery = useUploaderProducts(itemsParams, tab === "products");
  const partsQuery = useUploaderParts(itemsParams, tab === "parts");
  const updatesQuery = useUploaderUpdates(itemsParams, tab === "updates");

  const productItems: UploaderItem[] = (productsQuery.data?.data ?? []).map(
    (p) => ({
      key: p.id,
      image: p.primaryImage,
      title: p.name,
      code: p.productId,
      createdAt: p.createdAt,
      price: p.lowestPrice,
    }),
  );
  const partItems: UploaderItem[] = (partsQuery.data?.data ?? []).map((pt) => ({
    key: pt.id,
    image:
      pt.images?.find((img) => img.isPrimary)?.url ??
      pt.images?.[0]?.url ??
      null,
    title: pt.name,
    code: pt.partId,
    createdAt: pt.createdAt,
    price: pt.price,
  }));

  const active = tab === "products" ? productsQuery : partsQuery;
  const items = tab === "products" ? productItems : partItems;

  return (
    <PageContainer>
      <PageHeader
        title={uploader?.staff.name ?? "Uploader"}
        description="Everything this staff member created or updated in the selected period."
      >
        {canAnyInGroup(["rewards"]) && (
          <Button asChild variant="outline" size="sm" className="font-medium">
            <Link href={`/rewards/team/${encodeURIComponent(staffId)}`}>
              <AppIcon icon="solar:hand-money-linear" className="mr-1.5 size-4" />
              View rewards
            </Link>
          </Button>
        )}
        <Button asChild variant="ghost" size="sm" className="font-medium">
          <Link href="/uploads">
            <AppIcon icon="solar:arrow-left-linear" className="mr-1.5 size-4" />
            Back
          </Link>
        </Button>
      </PageHeader>

      <div className="space-y-6">
        <UploaderDateRange range={range} onChange={setRange} />

        <UploaderDetailHeader uploader={uploader} isLoading={report.isLoading} />

        <div>
          <UploaderItemsTabs
            tab={tab}
            onTabChange={setTab}
            productCount={uploader?.totals.products ?? 0}
            partCount={uploader?.totals.parts ?? 0}
            updateCount={uploader?.totals.updates ?? 0}
          />
          {tab === "updates" ? (
            <UploaderUpdatesList
              data={updatesQuery.data}
              isLoading={updatesQuery.isLoading}
              isError={updatesQuery.isError}
              page={page}
              onPageChange={setPage}
              onOpen={setOpenItem}
            />
          ) : (
            <UploaderItemsList
              items={items}
              isLoading={active.isLoading}
              isError={active.isError}
              meta={active.data?.meta}
              page={page}
              onPageChange={setPage}
              onOpen={(item) =>
                setOpenItem({
                  type: tab === "parts" ? "part" : "product",
                  id: item.key,
                  title: item.title,
                  image: item.image,
                })
              }
              emptyLabel={
                tab === "products"
                  ? "No products created in this period."
                  : "No parts created in this period."
              }
            />
          )}
        </div>
      </div>
      <CatalogItemSheet item={openItem} onClose={() => setOpenItem(null)} />
    </PageContainer>
  );
}
