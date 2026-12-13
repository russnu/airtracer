import { useState } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PublicServiceRecord } from "../../types/api";
import { useAuth } from "../../contexts/AuthContext";
import { useOutbox } from "../../hooks/useOutbox";
import {
  loadPassport,
  PassportUnavailableError,
  removeSavedPassport,
  savePassport,
} from "../../lib/offline/passports";
import type { PassportView } from "../../lib/offline/passports";
import {
  isQuotaExceededError,
  requestPersistentStorage,
} from "../../lib/offline/db";
import { OfflineBanner } from "../../components/OfflineBanner";
import { ShareLinkActions } from "../../components/ShareLinkActions";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { buttonClasses } from "../../components/ui/buttonClasses";
import { Spinner } from "../../components/ui/Spinner";
import { Alert } from "../../components/ui/Alert";
import { BackButton } from "../../components/ui/BackButton";
import { PhotoViewer } from "../../components/ui/PhotoViewer";
import {
  PiBarcodeBold,
  PiBuildingApartmentBold,
  PiCaretDownBold,
  PiGaugeBold,
  PiHouseBold,
  PiSnowflakeBold,
  PiSquaresFourBold,
  PiTagBold,
  PiUserGear,
} from "react-icons/pi";
import { DataIcon } from "../../components/ui/DataIcon";
import { equipmentTypeLabel } from "../../lib/equipmentType";
import { ServiceTimeline } from "../../components/service-records/ServiceTimeline";
import { Badge } from "../../components/ui/Badge";
import {
  serviceRecordState,
  serviceRecordStateBadgeVariant,
  serviceRecordStateLabel,
} from "../../components/service-records/serviceOutcome";

export function PassportPage() {
  const { token } = useParams<{ token: string }>();
  const { user, isLoading: isAuthLoading, hasRole } = useAuth();
  const { pathname } = useLocation();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const queryKey = ["passport", token, userId];
  const [saveError, setSaveError] = useState<string | null>(null);
  const { items: outboxItems } = useOutbox();

  const {
    data: view,
    isLoading,
    error,
  } = useQuery<PassportView, Error>({
    queryKey,
    queryFn: () => loadPassport(token!, userId),
    // Wait for the session so the saved-copy fallback knows the user.
    enabled: !!token && !isAuthLoading,
    // The query function falls back to the saved copy itself, so it must run
    // even when the browser reports no connection.
    networkMode: "always",
    retry: (failureCount, err) =>
      !(err instanceof PassportUnavailableError) && failureCount < 1,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!view || !userId || !token) {
        throw new Error("Sign in to save passports for offline use.");
      }
      const saved = await savePassport(token, view.data, userId);
      await requestPersistentStorage();
      return saved;
    },
    onSuccess: (saved) => {
      setSaveError(null);
      queryClient.setQueryData<PassportView>(queryKey, (current) =>
        current ? { ...current, saved } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["saved-passports"] });
    },
    onError: (err: Error) => {
      setSaveError(
        isQuotaExceededError(err)
          ? "This device is out of storage space. Remove other saved passports and try again."
          : "Could not save this passport on this device.",
      );
    },
  });

  const removeMutation = useMutation({
    mutationFn: (assetId: string) => removeSavedPassport(assetId),
    onSuccess: () => {
      setSaveError(null);
      queryClient.setQueryData<PassportView>(queryKey, (current) =>
        current ? { ...current, saved: null } : current,
      );
      queryClient.invalidateQueries({ queryKey: ["saved-passports"] });
    },
    onError: () => {
      setSaveError("Could not remove the offline copy.");
    },
  });

  if (isLoading || isAuthLoading) {
    return (
      <div className="flex justify-center items-center h-screen bg-primary-50">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !view) {
    const unavailable = error instanceof PassportUnavailableError;
    return (
      <div className="min-h-screen bg-primary-50 pb-12">
        <OfflineBanner />
        <PassportHeader isSignedIn={!!userId} returnPath={pathname} />
        <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 space-y-4">
          <Alert
            variant="error"
            title={unavailable ? "Passport Not Available" : "Error"}
          >
            {unavailable
              ? "The QR code you scanned is either invalid, inactive, or not found in our system."
              : error?.message || "Failed to load equipment passport."}
            {unavailable && error.removedOfflineCopy && (
              <> The offline copy saved on this device has been removed.</>
            )}
          </Alert>
          <div className="flex flex-col sm:flex-row gap-3">
            {userId ? (
              <>
                <Link to="/scan" className={buttonClasses("primary")}>
                  Scan another code
                </Link>
                <Link to="/dashboard" className={buttonClasses("outline")}>
                  Go to dashboard
                </Link>
              </>
            ) : (
              <Link
                to="/login"
                state={{ from: pathname }}
                className={buttonClasses("primary")}
              >
                Sign in
              </Link>
            )}
          </div>
        </main>
      </div>
    );
  }

  const { asset, serviceHistory } = view.data;
  const { saved } = view;
  const pendingForAsset = outboxItems.filter(
    (item) => item.assetId === asset.id && item.status !== "synced",
  );
  const isSavedCopy = view.source === "saved";
  // Only technicians can create service records (enforced by the API); signed-out
  // visitors are offered a login that returns them to the record form.
  const isTechnician = hasRole("TECHNICIAN");
  const createRecordPath = `/equipment/${asset.id}/service-records/new`;

  return (
    <div className="min-h-screen bg-primary-50 pb-12">
      <OfflineBanner />
      <PassportHeader isSignedIn={!!userId} returnPath={pathname} />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {isSavedCopy && saved && (
          <Alert variant="warning" title="Offline copy">
            Saved {new Date(saved.savedAt).toLocaleString()}, last updated{" "}
            {new Date(saved.refreshedAt).toLocaleString()}. It may be out of
            date, and photos are only available online.
          </Alert>
        )}

        {/* Offline save */}
        {userId && (
          <section>
            {saveError && (
              <Alert
                variant="error"
                className="mb-3"
                onDismiss={() => setSaveError(null)}
              >
                {saveError}
              </Alert>
            )}
            <Card
              padding="sm"
              className="flex flex-col sm:flex-row items-center justify-between gap-3"
            >
              <p className="text-sm text-primary-600 text-center sm:text-left">
                {saved
                  ? "Saved on this device for offline viewing (text only)."
                  : "Save this passport to view it without a connection."}
              </p>
              {saved ? (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={removeMutation.isPending}
                  onClick={() => removeMutation.mutate(saved.assetId)}
                >
                  Remove offline copy
                </Button>
              ) : (
                <Button
                  size="sm"
                  isLoading={saveMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                >
                  Save for offline
                </Button>
              )}
            </Card>
          </section>
        )}

        {/* Sharing; saved copies have no API-provided link to share. */}
        {view.data.url && (
          <section>
            <Card
              padding="sm"
              className="flex flex-col sm:flex-row sm:items-start justify-between gap-3"
            >
              <p className="text-sm text-primary-600 text-center sm:text-left sm:pt-2">
                Anyone with the link can view this passport.
              </p>
              <ShareLinkActions
                url={view.data.url}
                title={`${asset.brand} ${asset.model} — AirTracer passport`}
                className="flex flex-col items-center sm:items-end"
              />
            </Card>
          </section>
        )}

        {/* Equipment Info */}
        <section>
          <h2 className="text-lg font-semibold text-brand-tertiary mb-4">
            Equipment Details
          </h2>
          <Card className="p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiTagBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Brand / Model
                  </p>
                  <p className="font-semibold text-primary-900">
                    {asset.brand} {asset.model && `/ ${asset.model}`}
                  </p>
                </div>
              </div>
              {asset.serialNumber && (
                <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiBarcodeBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Serial Number
                    </p>
                    <p className="font-semibold text-primary-900">
                      {asset.serialNumber}
                    </p>
                  </div>
                </div>
              )}
              {asset.equipmentType && (
                <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiSquaresFourBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Equipment Type
                    </p>
                    <p className="font-semibold text-primary-900">
                      {equipmentTypeLabel(asset.equipmentType)}
                    </p>
                  </div>
                </div>
              )}
              {asset.capacity != null && (
                <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiGaugeBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Capacity
                    </p>
                    <p className="font-semibold text-primary-900">
                      {asset.capacity} {asset.capacityUnit ?? ""}
                    </p>
                  </div>
                </div>
              )}
              {asset.refrigerant && (
                <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiSnowflakeBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Refrigerant
                    </p>
                    <p className="font-semibold text-primary-900">
                      {asset.refrigerant}
                    </p>
                  </div>
                </div>
              )}
              {asset.location && (
                <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiBuildingApartmentBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Location
                    </p>
                    <p className="font-semibold text-primary-900">
                      {asset.location}
                    </p>
                  </div>
                </div>
              )}
              {asset.installationDate && (
                <div className="flex items-center gap-2 pb-2 w-full">
                  <span>
                    <DataIcon icon={PiGaugeBold} />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                      Installation Date
                    </p>
                    <p className="font-semibold text-primary-900">
                      {new Date(asset.installationDate).toLocaleDateString(
                        undefined,
                        { year: "numeric", month: "long", day: "numeric" },
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </section>

        {/* Technician CTA */}
        {(isTechnician || !userId) && (
          <section>
            <Card className="p-4 bg-accent-50 border-accent-100 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-sm text-accent-700 text-center sm:text-left">
                {isTechnician
                  ? "Record maintenance for this unit."
                  : "Are you an authorized technician servicing this unit? Log in to record maintenance."}
              </p>
              {isTechnician ? (
                <Link
                  to={createRecordPath}
                  className={buttonClasses(
                    "primary",
                    "md",
                    "whitespace-nowrap",
                  )}
                >
                  Add Service Record
                </Link>
              ) : (
                <Link
                  to="/login"
                  // Accounts that cannot add records return to the passport.
                  state={{ from: createRecordPath, fallbackFrom: pathname }}
                  className={buttonClasses(
                    "primary",
                    "md",
                    "whitespace-nowrap",
                  )}
                >
                  Log in to add a record
                </Link>
              )}
            </Card>
          </section>
        )}

        {/* Records saved on this device but not uploaded yet */}
        {pendingForAsset.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold text-brand-tertiary mb-1">
              Pending sync on this device
            </h2>
            <p className="text-sm text-primary-500 mb-4">
              Not part of the service history until uploaded.{" "}
              <Link to="/sync" className="text-accent-700 underline">
                View pending sync
              </Link>
            </p>
            <ul className="space-y-2">
              {pendingForAsset.map((item) => (
                <li key={item.clientRequestId}>
                  <Card
                    padding="sm"
                    className="flex items-center justify-between gap-3 border-dashed"
                  >
                    <div>
                      <p className="font-medium text-primary-900">
                        {item.payload.serviceType}
                      </p>
                      <p className="text-sm text-primary-500">
                        {new Date(
                          item.payload.serviceDate,
                        ).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        item.status === "needs_attention"
                          ? "text-error-700"
                          : "text-warning-600"
                      }`}
                    >
                      {item.status === "needs_attention"
                        ? "Needs attention"
                        : "Waiting to sync"}
                    </span>
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Service History */}
        <section>
          <h2 className="text-lg font-semibold text-brand-tertiary mb-4">
            Service History
          </h2>

          <ServiceTimeline
            records={serviceHistory}
            getState={serviceRecordState}
            emptyState={
              <Card className="p-8 text-center text-primary-500">
                No service records found for this equipment.
              </Card>
            }
            renderRecord={(record) => (
              <ServiceRecordItem
                record={record}
                offlinePhotoCount={view.photoCounts[record.id] ?? 0}
              />
            )}
          />
        </section>
      </main>
    </div>
  );
}

/**
 * The passport is public and sits outside AppLayout, so it carries its own
 * way back into the app. A cold QR entry has no in-app history: signed-in
 * users then go back to the dashboard, and signed-out visitors get no Back.
 */
function PassportHeader({
  isSignedIn,
  returnPath,
}: {
  isSignedIn: boolean;
  /** Where "Sign in" returns to after login. */
  returnPath: string;
}) {
  const brandClasses = "text-xl font-black";
  const actionClasses =
    "shrink-0 inline-flex items-center gap-2 h-11 px-3 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 focus-visible:ring-offset-2 focus-visible:ring-offset-primary-900";

  return (
    <header className="bg-primary-900 text-white py-4 px-4 shadow-md">
      <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <BackButton fallback={isSignedIn ? "/dashboard" : null} tone="dark" />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            {isSignedIn ? (
              <Link
                to="/dashboard"
                className={`${brandClasses} rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400 flex gap-1.5 items-center`}
              >
                <img src="/logo.svg" alt="" className="h-9 w-auto" />
                <span>
                  <span className="text-brand-primary">Air</span>
                  <span className="text-brand-secondary">Tracer</span>
                </span>
              </Link>
            ) : (
              <div className={`${brandClasses} flex gap-1.5 items-center`}>
                <img src="/logo.svg" alt="" className="h-9 w-auto" />
                <span>
                  <span className="text-brand-primary">Air</span>
                  <span className="text-brand-secondary">Tracer</span>
                </span>
              </div>
            )}
            <span className="text-xs sm:text-sm font-medium text-primary-300 bg-primary-800 px-2 py-1 rounded whitespace-nowrap">
              Digital Passport
            </span>
          </div>
        </div>
        {isSignedIn ? (
          <Link
            to="/dashboard"
            className={`${actionClasses} text-primary-100 hover:bg-primary-800`}
          >
            <PiHouseBold className="w-5 h-5" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Dashboard</span>
          </Link>
        ) : (
          <Link
            to="/login"
            state={{ from: returnPath }}
            className={`${actionClasses} text-accent-400 hover:bg-primary-800 hover:text-accent-300`}
          >
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

function ServiceRecordItem({
  record,
  offlinePhotoCount,
}: {
  record: PublicServiceRecord;
  /** Photos left out of a saved offline copy. */
  offlinePhotoCount: number;
}) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const m = record.measurements;
  const hasMeasurements =
    m &&
    (m.suctionPressure !== null ||
      m.dischargePressure !== null ||
      m.current !== null ||
      m.voltage !== null ||
      m.returnAirTemp !== null ||
      m.supplyAirTemp !== null);
  const state = serviceRecordState(record);
  const isVoided = state === "VOIDED";

  return (
    <Card
      padding="none"
      className={`overflow-hidden ${isVoided ? "opacity-75" : ""}`}
    >
      <div className="p-4 sm:p-5 border-b border-primary-100 bg-white">
        <div className="flex flex-wrap justify-between items-start gap-2">
          <h3
            className={`text-base font-semibold text-brand-tertiary break-words ${
              isVoided ? "line-through" : ""
            }`}
          >
            {record.serviceType}
          </h3>
          <Badge
            variant={serviceRecordStateBadgeVariant(state)}
            className="shrink-0"
          >
            {serviceRecordStateLabel(state)}
          </Badge>
        </div>

        {isVoided && (
          <div className="mt-3 p-3 rounded-lg border border-primary-200 bg-primary-50 text-sm text-primary-700">
            <p className="font-medium">
              Voided on {new Date(record.voidedAt!).toLocaleDateString()}
            </p>
            <p className="mt-1 whitespace-pre-wrap">
              {record.voidReason ?? "No reason recorded."}
            </p>
            {record.outcome && (
              <p className="mt-1 text-xs text-primary-500">
                Recorded outcome: {serviceRecordStateLabel(record.outcome)}
              </p>
            )}
          </div>
        )}

        {record.description && (
          <p className="text-sm text-primary-700 mt-3 whitespace-pre-wrap">
            {record.description}
          </p>
        )}

        {record.technician?.name && (
          <div className="p-3 border border-primary-200 bg-primary-50 rounded-lg mt-4">
            <p className="text-xs text-primary-500 flex items-center">
              <span className="mr-2">
                <PiUserGear className="w-4 h-4" />
              </span>
              <span>
                Technician: <b>{record.technician.name}</b>
              </span>
            </p>
          </div>
        )}
      </div>

      <details className="group border-t border-primary-100 bg-primary-50">
        <summary className="cursor-pointer p-3 text-sm font-medium text-primary-600 hover:text-primary-900 flex items-center justify-between">
          <span>View Detailed Measurements & Findings</span>
          <span className="transition group-open:rotate-180">
            <PiCaretDownBold className="w-4 h-4" />
          </span>
        </summary>
        <div className="p-5 pt-2 text-sm text-primary-600 border-t border-primary-100 space-y-6">
          {/* Measurements */}
          {hasMeasurements && (
            <div>
              <h4 className="font-semibold text-primary-900 mb-3 text-xs uppercase tracking-wider">
                Diagnostic Measurements
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-4 gap-x-6">
                {m.suctionPressure !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Suction Pressure
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.suctionPressure} PSI
                    </span>
                  </div>
                )}
                {m.dischargePressure !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Discharge Pressure
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.dischargePressure} PSI
                    </span>
                  </div>
                )}
                {m.current !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Current
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.current} A
                    </span>
                  </div>
                )}
                {m.voltage !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Voltage
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.voltage} V
                    </span>
                  </div>
                )}
                {m.returnAirTemp !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Return Air Temp
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.returnAirTemp} °C
                    </span>
                  </div>
                )}
                {m.supplyAirTemp !== null && (
                  <div>
                    <span className="block text-xs text-primary-400">
                      Supply Air Temp
                    </span>
                    <span className="font-medium text-primary-900">
                      {m.supplyAirTemp} °C
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Findings & Recommendations */}
          {(record.findings || record.recommendations) && (
            <div className="space-y-4">
              {record.findings && (
                <div>
                  <h4 className="font-semibold text-primary-900 mb-1 text-xs uppercase tracking-wider">
                    Findings
                  </h4>
                  <p className="whitespace-pre-wrap bg-white p-3 rounded border border-primary-200">
                    {record.findings}
                  </p>
                </div>
              )}
              {record.recommendations && (
                <div>
                  <h4 className="font-semibold text-primary-900 mb-1 text-xs uppercase tracking-wider">
                    Recommendations
                  </h4>
                  <p className="whitespace-pre-wrap bg-white p-3 rounded border border-primary-200">
                    {record.recommendations}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Photos */}
          {record.photos && record.photos.length > 0 && (
            <div>
              <h4 className="font-semibold text-primary-900 mb-3 text-xs uppercase tracking-wider">
                Photo Evidence
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {record.photos.map((photo, i) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setViewerIndex(i)}
                    aria-label={`View photo ${i + 1} of ${record.photos.length}`}
                    className="relative group/photo rounded-lg overflow-hidden border border-primary-200 aspect-square cursor-pointer w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500"
                  >
                    <img
                      src={photo.url}
                      alt="Service evidence"
                      className="w-full h-full object-cover transition-transform group-hover/photo:scale-105 group-focus-visible/photo:scale-105"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {offlinePhotoCount > 0 && (
            <p className="text-xs text-primary-500">
              {offlinePhotoCount} photo{offlinePhotoCount === 1 ? "" : "s"} —
              available online.
            </p>
          )}
        </div>
      </details>

      <PhotoViewer
        photos={record.photos}
        index={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onIndexChange={setViewerIndex}
      />
    </Card>
  );
}
