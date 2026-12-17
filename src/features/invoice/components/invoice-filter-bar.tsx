"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FilterBar,
  FilterSearch,
  filterControlClass,
} from "@/components/shared/filter-bar";
import type { InvoiceStatus } from "../types/invoice";

interface InvoiceFilterBarProps<S extends string = InvoiceStatus> {
  search: string;
  onSearchChange: (value: string) => void;
  status: S | "";
  onStatusChange: (value: S | "") => void;
  /** The statuses to offer. Defaults to the order-invoice statuses. */
  statusOptions?: readonly { value: S; label: string }[];
}

const STATUS_OPTIONS: { value: InvoiceStatus; label: string }[] = [
  { value: "ISSUED", label: "Issued" },
  { value: "PAID", label: "Paid" },
  { value: "APPROVED", label: "Approved" },
  { value: "PARTIALLY_APPROVED", label: "Partially approved" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

export function InvoiceFilterBar<S extends string = InvoiceStatus>({
  search,
  onSearchChange,
  status,
  onStatusChange,
  statusOptions,
}: InvoiceFilterBarProps<S>) {
  const options = (statusOptions ?? STATUS_OPTIONS) as readonly {
    value: S;
    label: string;
  }[];
  return (
    <FilterBar>
      <Select
        value={status || "ALL"}
        onValueChange={(val) =>
          onStatusChange(val === "ALL" ? "" : (val as S))
        }
      >
        <SelectTrigger className={filterControlClass}>
          <SelectValue placeholder="All status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All status</SelectItem>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <FilterSearch
        placeholder="Search invoice"
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
      />
    </FilterBar>
  );
}
