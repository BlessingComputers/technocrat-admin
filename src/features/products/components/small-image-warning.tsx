import { Badge } from "@/components/ui/badge";
import { AppIcon } from "@/components/shared/app-icon";
import { cn } from "@/lib/utils/cn";
import {
  MIN_PRODUCT_IMAGE_EDGE,
  isSmallProductImage,
  smallImagesNote,
  type ImageSize,
} from "../utils/image-size";

/**
 * Corner badge on a gallery tile whose photo is too small for the product
 * page. Renders nothing until the image is measured, or when it is big enough.
 */
export function SmallImageBadge({
  size,
  className,
}: {
  size: ImageSize | undefined;
  className?: string;
}) {
  if (!size || !isSmallProductImage(size)) return null;
  return (
    <Badge
      variant="warning"
      title={`Smaller than ${MIN_PRODUCT_IMAGE_EDGE} px. It will look blurry on the product page.`}
      className={cn(
        "absolute bottom-1.5 left-1.5 z-10 gap-1 px-1.5 text-xs tabular-nums",
        className,
      )}
    >
      <AppIcon icon="solar:danger-triangle-linear" className="size-3" />
      {size.width}×{size.height}
    </Badge>
  );
}

/** One line above a gallery that holds small photos. A warning, not a block. */
export function SmallImagesNote({ count }: { count: number }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning-ink"
    >
      <AppIcon
        icon="solar:danger-triangle-linear"
        className="mt-px size-4 shrink-0"
      />
      {smallImagesNote(count)}
    </p>
  );
}
