import { useState } from "react";
import type { ChangeEvent } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  serviceRecordsApi,
  servicePhotosApi,
  ApiClientError,
} from "../../lib/api-client";
import { Card } from "../../components/ui/Card";
import { Badge } from "../../components/ui/Badge";
import { Spinner } from "../../components/ui/Spinner";
import { Alert } from "../../components/ui/Alert";
import { PageHeader } from "../../components/ui/PageHeader";
import { Button } from "../../components/ui/Button";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { PhotoViewer } from "../../components/ui/PhotoViewer";
import { BackButton } from "../../components/ui/BackButton";
import { Textarea } from "../../components/ui/Textarea";
import type { ServiceRecord } from "../../types/api";
import { useAuth } from "../../contexts/AuthContext";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { useGoBack } from "../../hooks/useGoBack";
import {
  serviceRecordState,
  serviceRecordStateBadgeVariant,
  serviceRecordStateLabel,
} from "../../components/service-records/serviceOutcome";

const MEASUREMENTS: {
  key: keyof Pick<
    ServiceRecord,
    | "suctionPressure"
    | "dischargePressure"
    | "current"
    | "voltage"
    | "returnAirTemp"
    | "supplyAirTemp"
  >;
  label: string;
  unit: string;
}[] = [
  { key: "suctionPressure", label: "Suction Pressure", unit: "PSI" },
  { key: "dischargePressure", label: "Discharge Pressure", unit: "PSI" },
  { key: "current", label: "Current", unit: "A" },
  { key: "voltage", label: "Voltage", unit: "V" },
  { key: "returnAirTemp", label: "Return Air Temp", unit: "°C" },
  { key: "supplyAirTemp", label: "Supply Air Temp", unit: "°C" },
];

export function ServiceRecordDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const { user, hasRole } = useAuth();
  // Opened from a deep link there is no page to return to, so leave to a list.
  const backFallback = hasRole("TECHNICIAN")
    ? "/service-records"
    : "/dashboard";
  const { goBack } = useGoBack(backFallback);
  const isOnline = useOnlineStatus();

  const [voidError, setVoidError] = useState<string | null>(null);
  const [isVoidDialogOpen, setIsVoidDialogOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidReasonError, setVoidReasonError] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const {
    data: record,
    isLoading: isLoadingRecord,
    error: recordError,
  } = useQuery({
    queryKey: ["service-records", id],
    queryFn: () => serviceRecordsApi.findOne(id!),
    enabled: !!id,
  });

  const { data: photos = [], isLoading: isLoadingPhotos } = useQuery({
    queryKey: ["service-photos", id],
    queryFn: () => servicePhotosApi.findByServiceRecord(id!),
    enabled: !!id,
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) =>
      servicePhotosApi.upload(id!, file, caption || undefined),
    onSuccess: () => {
      setSelectedFile(null);
      setCaption("");
      setUploadError(null);
      queryClient.invalidateQueries({ queryKey: ["service-photos", id] });
    },
    onError: (err) => {
      setUploadError(
        err instanceof ApiClientError ? err.message : "Failed to upload photo.",
      );
    },
  });

  const closeVoidDialog = () => {
    setIsVoidDialogOpen(false);
    setVoidReason("");
    setVoidReasonError(null);
  };

  const voidMutation = useMutation({
    mutationFn: (reason: string) =>
      serviceRecordsApi.voidRecord(id!, { reason }),
    onSuccess: (updated) => {
      setVoidError(null);
      closeVoidDialog();
      // The PATCH response has no asset, so keep the one already loaded.
      queryClient.setQueryData<ServiceRecord>(
        ["service-records", id],
        (current) =>
          current
            ? {
                ...current,
                voidedAt: updated.voidedAt,
                voidReason: updated.voidReason,
              }
            : current,
      );
      queryClient.invalidateQueries({ queryKey: ["service-records", "mine"] });
      queryClient.invalidateQueries({ queryKey: ["assets"] });
    },
    onError: (err) => {
      closeVoidDialog();
      setVoidError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to void the record.",
      );
    },
  });

  const handleConfirmVoid = () => {
    const reason = voidReason.trim();
    if (!reason) {
      setVoidReasonError("Enter why this record is being voided.");
      return;
    }
    voidMutation.mutate(reason);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const handleUpload = () => {
    if (selectedFile) {
      uploadMutation.mutate(selectedFile);
    }
  };

  if (isLoadingRecord) {
    return (
      <div className="p-8 flex justify-center h-[50vh] items-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (recordError || !record) {
    return (
      <div className="max-w-4xl mx-auto p-4 sm:p-6">
        <Alert variant="error" title="Error">
          Failed to load service record details.
        </Alert>
        <Button variant="outline" className="mt-4" onClick={goBack}>
          Go Back
        </Button>
      </div>
    );
  }

  // The API enforces these; they only decide which controls to show.
  const isRecordTechnician = !!user && user.id === record.technicianId;
  const isVoided = !!record.voidedAt;
  const canAddPhotos =
    !isVoided &&
    (isRecordTechnician || (!!user && user.id === record.asset?.ownerId));
  const state = serviceRecordState(record);
  const recordedMeasurements = MEASUREMENTS.filter(
    ({ key }) => record[key] !== null,
  );

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 pb-20">
      <div className="mb-6 flex items-start space-x-4">
        <BackButton fallback={backFallback} />
        <PageHeader
          title="Service Record Details"
          description={`Logged on ${new Date(record.serviceDate).toLocaleDateString()}`}
        />
      </div>

      <div className="space-y-6">
        <Card className="p-6">
          <div className="flex justify-between items-start mb-6 border-b border-primary-100 pb-4">
            <div>
              <h2 className="text-xl font-bold text-brand-tertiary break-words">
                {record.serviceType}
              </h2>
              {record.asset && (
                <p className="text-sm font-medium text-primary-700 mt-1 break-words">
                  {record.asset.brand} {record.asset.model}
                  {record.asset.serialNumber && (
                    <span className="font-normal text-primary-500">
                      {" "}
                      · {record.asset.serialNumber}
                    </span>
                  )}
                </p>
              )}
              <p className="text-primary-500 text-xs mt-1">
                Record ID: {record.id}
              </p>
            </div>
            <Badge
              variant={serviceRecordStateBadgeVariant(state)}
              className="shrink-0"
            >
              {serviceRecordStateLabel(state)}
            </Badge>
          </div>

          {isVoided && (
            <Alert variant="warning" title="Voided record" className="mb-6">
              <p>
                Voided on {new Date(record.voidedAt!).toLocaleDateString()}.{" "}
                {record.voidReason ?? "No reason recorded."}
              </p>
              {record.outcome && (
                <p className="mt-1">
                  Recorded outcome: {serviceRecordStateLabel(record.outcome)}.
                </p>
              )}
            </Alert>
          )}

          {voidError && (
            <Alert
              variant="error"
              className="mb-6"
              onDismiss={() => setVoidError(null)}
            >
              {voidError}
            </Alert>
          )}

          {/* Voiding: only the technician who created the record */}
          {isRecordTechnician && !isVoided && (
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!isOnline || voidMutation.isPending}
                onClick={() => setIsVoidDialogOpen(true)}
              >
                Void record
              </Button>
              {!isOnline && (
                <span className="text-sm text-primary-500">
                  Voiding needs a connection.
                </span>
              )}
            </div>
          )}

          {record.description && (
            <div className="mb-6">
              <h3 className="text-sm font-bold text-primary-500 uppercase mb-2">
                Description of Work
              </h3>
              <p className="text-sm text-primary-900 whitespace-pre-wrap bg-primary-50 p-4 rounded-lg border border-primary-100">
                {record.description}
              </p>
            </div>
          )}

          {/* Measurements */}
          {recordedMeasurements.length > 0 && (
            <div className="mb-6">
              <h3 className="text-sm font-bold text-primary-500 uppercase mb-3">
                Diagnostic Measurements
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6 bg-primary-50 p-4 rounded-lg border border-primary-100">
                {recordedMeasurements.map(({ key, label, unit }) => (
                  <div key={key}>
                    <span className="block text-xs text-primary-400">
                      {label}
                    </span>
                    <span className="font-medium text-primary-900">
                      {record[key]} {unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Findings & Recommendations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="mb-6">
              <h3 className="text-sm font-bold text-primary-500 uppercase mb-2">
                Findings
              </h3>
              <div className="text-sm bg-primary-50 p-4 rounded-lg border border-primary-100 h-full min-h-20">
                {record.findings ? (
                  <p className="text-primary-900 whitespace-pre-wrap">
                    {record.findings}
                  </p>
                ) : (
                  <p className="text-primary-400 italic text-sm">
                    No findings recorded.
                  </p>
                )}
              </div>
            </div>
            <div className="mb-6">
              <h3 className="text-sm font-bold text-primary-500 uppercase mb-2">
                Recommendations
              </h3>
              <div className="text-sm bg-primary-50 p-4 rounded-lg border border-primary-100 h-full min-h-20">
                {record.recommendations ? (
                  <p className="text-primary-900 whitespace-pre-wrap">
                    {record.recommendations}
                  </p>
                ) : (
                  <p className="text-primary-400 italic text-sm">
                    No recommendations recorded.
                  </p>
                )}
              </div>
            </div>
          </div>
        </Card>

        {/* Photos Evidence */}
        <Card className="p-6">
          <h3 className="text-lg font-semibold text-brand-tertiary border-b border-primary-100 pb-3 mb-4">
            Photo Evidence
          </h3>

          {uploadError && (
            <Alert variant="error" title="Upload Error" className="mb-4">
              {uploadError}
            </Alert>
          )}

          {/* Upload input: the asset owner or the record's technician */}
          {canAddPhotos && (
            <div className="mb-6 p-4 border border-dashed border-primary-300 rounded-lg bg-primary-50">
              <h4 className="text-sm font-medium text-primary-700 mb-2">
                Attach Photo
              </h4>
              <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="text-sm text-primary-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-accent-50 file:text-accent-700 hover:file:bg-accent-100"
                />
                <input
                  type="text"
                  placeholder="Caption (optional)"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  className="flex-1 rounded-lg border border-primary-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-accent-500"
                />
                <Button
                  size="sm"
                  disabled={
                    !selectedFile || !isOnline || uploadMutation.isPending
                  }
                  isLoading={uploadMutation.isPending}
                  onClick={handleUpload}
                >
                  Upload Photo
                </Button>
              </div>
              {!isOnline && (
                <p className="text-sm text-primary-500 mt-2">
                  Photo uploads need a connection.
                </p>
              )}
            </div>
          )}

          {isLoadingPhotos ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : photos.length === 0 ? (
            <div className="bg-primary-50 border border-primary-100 rounded-lg p-8 text-center">
              <p className="text-primary-500 italic">
                No photos attached to this record.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {photos.map((photo, i) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setViewerIndex(i)}
                  aria-label={`View photo ${i + 1} of ${photos.length}`}
                  className="relative group rounded-lg overflow-hidden border border-primary-200 aspect-square cursor-pointer w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
                >
                  <img
                    src={photo.url}
                    alt={photo.caption || "Service photo"}
                    className="w-full h-full object-cover transition-transform group-hover:scale-105 group-focus-visible:scale-105"
                  />
                  {photo.caption && (
                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-xs p-2 truncate">
                      {photo.caption}
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      <PhotoViewer
        photos={photos}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onIndexChange={setViewerIndex}
      />

      <ConfirmDialog
        open={isVoidDialogOpen}
        title="Void this record?"
        confirmLabel="Void record"
        isConfirming={voidMutation.isPending}
        onConfirm={handleConfirmVoid}
        onCancel={closeVoidDialog}
      >
        <p className="mb-4">
          The record stays in the equipment's history, labelled as voided.
          Voiding cannot be undone. If details were wrong, create a new record
          with the correct ones.
        </p>
        <Textarea
          id="void-reason"
          label="Reason"
          required
          maxLength={500}
          rows={3}
          value={voidReason}
          error={voidReasonError ?? undefined}
          onChange={(e) => {
            setVoidReason(e.target.value);
            setVoidReasonError(null);
          }}
        />
      </ConfirmDialog>
    </div>
  );
}
