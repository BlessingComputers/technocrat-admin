"use client";

import { useId, useState } from "react";
import { toast } from "react-hot-toast";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AppIcon } from "@/components/shared/app-icon";
import { ConfirmModal } from "@/components/shared/confirm-modal";
import { getErrorMessage } from "@/lib/api/error-message";
import { cn } from "@/lib/utils/cn";

import { useFxStatus, useUpdateFxSettings } from "../api/fx.queries";
import type { FxRounding, FxSettings, FxSettingsInput } from "../types/fx";
import {
  buildSettingsPatch,
  PERCENT_LIMITS,
  ROUNDING_LABELS,
  settingsToForm,
  type FxSettingsErrors,
  type FxSettingsForm,
} from "../utils/fx-controls";

type PercentField = keyof typeof PERCENT_LIMITS;

function PercentInput({
  id,
  label,
  hint,
  value,
  error,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  error?: string;
  disabled: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-muted-foreground">
        {label}
      </Label>
      <div className="relative max-w-[160px]">
        <Input
          id={id}
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={`${id}-hint`}
          className="h-10 pr-8 tabular-nums"
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
          %
        </span>
      </div>
      <p
        id={`${id}-hint`}
        className={cn("text-xs", error ? "text-destructive-ink" : "text-muted-foreground")}
      >
        {error ?? hint}
      </p>
    </div>
  );
}

function SwitchRow({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border px-4 py-3">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
        </Label>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

function SettingsFields({ saved, canEdit }: { saved: FxSettings; canEdit: boolean }) {
  const ids = useId();
  const update = useUpdateFxSettings();
  const [form, setForm] = useState<FxSettingsForm>(() => settingsToForm(saved));
  const [errors, setErrors] = useState<FxSettingsErrors>({});
  const [more, setMore] = useState(false);
  const [confirmOn, setConfirmOn] = useState<FxSettingsInput | null>(null);

  const disabled = !canEdit || update.isPending;
  const set = (patch: Partial<FxSettingsForm>) => setForm((f) => ({ ...f, ...patch }));
  const setPercent = (field: PercentField) => (v: string) => {
    set({ [field]: v });
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  function send(patch: FxSettingsInput) {
    update.mutate(patch, {
      onSuccess: () => {
        setConfirmOn(null);
        toast.success("Settings saved.");
      },
      onError: (err) => {
        setConfirmOn(null);
        toast.error(getErrorMessage(err, "The settings were not saved."));
      },
    });
  }

  function save() {
    const result = buildSettingsPatch(saved, form);
    if (!result.ok) {
      setErrors(result.errors);
      // A hidden field with an error must be visible.
      if (
        result.errors.minChangePercent ||
        result.errors.approvalThresholdPercent ||
        result.errors.maxSourceGapPercent
      ) {
        setMore(true);
      }
      return;
    }
    setErrors({});
    if (Object.keys(result.patch).length === 0) {
      toast("Nothing changed.");
      return;
    }
    if (result.patch.autoUpdateEnabled === true) {
      setConfirmOn(result.patch);
      return;
    }
    send(result.patch);
  }

  return (
    <>
      <div className="grid gap-3 lg:grid-cols-2">
        <SwitchRow
          id={`${ids}-auto`}
          label="Auto-update"
          hint="On: each scheduled check can change prices. A move above the approval limit waits for a super admin. Off: a scheduled check only records the rate."
          checked={form.autoUpdateEnabled}
          disabled={disabled}
          onChange={(v) => set({ autoUpdateEnabled: v })}
        />
        <SwitchRow
          id={`${ids}-decrease`}
          label="Lower prices when the rate falls"
          hint="Off: a falling rate never lowers a price. A rate you set by hand still can."
          checked={form.allowDecrease}
          disabled={disabled}
          onChange={(v) => set({ allowDecrease: v })}
        />
      </div>

      <PercentInput
        id={`${ids}-gap`}
        label="Gap"
        hint="Added on top of the official rate. 5 means the official rate plus 5%."
        value={form.gapPercent}
        error={errors.gapPercent}
        disabled={disabled}
        onChange={setPercent("gapPercent")}
      />

      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setMore((m) => !m)}
          aria-expanded={more}
          className="flex items-center gap-1.5 text-sm font-medium text-primary-ink"
        >
          <AppIcon
            icon="solar:alt-arrow-down-linear"
            className={cn("size-4 transition-transform", more && "rotate-180")}
          />
          {more ? "Fewer settings" : "More settings"}
        </button>
        {more && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <PercentInput
              id={`${ids}-min`}
              label="Minimum change"
              hint="A smaller move changes nothing."
              value={form.minChangePercent}
              error={errors.minChangePercent}
              disabled={disabled}
              onChange={setPercent("minChangePercent")}
            />
            <PercentInput
              id={`${ids}-approval`}
              label="Approval limit"
              hint="A bigger move waits for approval."
              value={form.approvalThresholdPercent}
              error={errors.approvalThresholdPercent}
              disabled={disabled}
              onChange={setPercent("approvalThresholdPercent")}
            />
            <PercentInput
              id={`${ids}-sources`}
              label="Source difference"
              hint="Sources further apart than this hold the check."
              value={form.maxSourceGapPercent}
              error={errors.maxSourceGapPercent}
              disabled={disabled}
              onChange={setPercent("maxSourceGapPercent")}
            />
            <div className="space-y-1.5">
              <Label htmlFor={`${ids}-rounding`} className="text-xs font-semibold text-muted-foreground">
                Rounding
              </Label>
              <Select
                value={form.roundingStrategy}
                onValueChange={(v) => set({ roundingStrategy: v as FxRounding })}
                disabled={disabled}
              >
                <SelectTrigger id={`${ids}-rounding`} className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ROUNDING_LABELS) as FxRounding[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {ROUNDING_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">For the new Naira prices.</p>
            </div>
          </div>
        )}
      </div>

      {canEdit ? (
        <div className="flex justify-end gap-3">
          <Button
            variant="ghost"
            onClick={() => {
              setForm(settingsToForm(saved));
              setErrors({});
            }}
            disabled={update.isPending}
          >
            Reset
          </Button>
          <Button onClick={save} disabled={update.isPending}>
            {update.isPending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Only a super admin can change the settings.</p>
      )}

      <ConfirmModal
        isOpen={confirmOn != null}
        onClose={() => {
          // Cancel means "keep it off": the switch must not stay on unsaved.
          setConfirmOn(null);
          set({ autoUpdateEnabled: saved.autoUpdateEnabled });
        }}
        onConfirm={() => confirmOn && send(confirmOn)}
        title="Turn on auto-update?"
        description="From the next scheduled check, prices of linked items change with the rate. A move above the approval limit still waits for a super admin."
        confirmText="Turn on and save"
        isPending={update.isPending}
      />
    </>
  );
}

/**
 * `PATCH /pricing/fx/settings`. Every reader sees the values; only a super
 * admin can change them. The form sends only the fields that changed.
 */
export function FxSettingsCard({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, isError } = useFxStatus();

  return (
    <Card>
      <CardContent className="space-y-5 p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary-ink">
            <AppIcon icon="solar:settings-linear" className="size-5" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-base font-semibold text-foreground">Settings</h2>
            <p className="text-sm text-muted-foreground">
              How the scheduled checks change prices.
            </p>
          </div>
        </div>

        {isLoading ? (
          <Skeleton className="h-[160px] rounded-lg" />
        ) : isError || !data ? (
          <p className="text-sm text-muted-foreground">The settings are not available right now.</p>
        ) : (
          // A save, or a change by another super admin, starts the form again
          // from the saved values. Keyed on the settings alone: a rate check
          // also moves `updatedAt`, and must not clear what someone types.
          <SettingsFields
            key={JSON.stringify(settingsToForm(data.settings))}
            saved={data.settings}
            canEdit={canEdit}
          />
        )}
      </CardContent>
    </Card>
  );
}
